import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  LlmService,
  buildDialoguePrompt,
  parseDialogueResponse,
} from '../server/llm';
import { Rng } from '../server/rng';
import { generateFallbackConversation } from '../server/dialogue';
import { World } from '../server/world';

async function waitFor(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timed out');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe('LLM response handling', () => {
  const a = { id: 'mara', name: '玛拉', alias: 'Mara' };
  const b = { id: 'theo', name: '西奥', alias: 'Theo' };

  it('parses plain, fenced and think-wrapped JSON', () => {
    const plain = '{"lines":[{"speaker":"mara","text":"一"},{"speaker":"theo","text":"二"}]}';
    expect(parseDialogueResponse(plain, a, b)).toEqual([
      { speakerId: 'mara', text: '一' },
      { speakerId: 'theo', text: '二' },
    ]);
    const fenced = '好的，这是对话：\n```json\n' + plain + '\n```';
    expect(parseDialogueResponse(fenced, a, b)).toHaveLength(2);
    const think = '<think>先想一想 {不是JSON}</think>' + plain;
    expect(parseDialogueResponse(think, a, b)).toHaveLength(2);
    expect(parseDialogueResponse('{"lines":[]}', a, b)).toBeNull();
    expect(parseDialogueResponse('not json at all', a, b)).toBeNull();
  });

  it('accepts human names and A/B labels as speaker aliases', () => {
    const raw = JSON.stringify({
      lines: [
        { speaker: '玛拉', text: '“早上好呀。”' },
        { speaker: 'Theo', text: '“今天的肉桂卷刚出炉。”' },
        { speaker: 'B', text: '第三句。' },
      ],
    });
    const parsed = parseDialogueResponse(raw, a, b);
    expect(parsed?.map((l) => l.speakerId)).toEqual(['mara', 'theo', 'theo']);
    expect(parsed?.[0]?.text).toBe('早上好呀。');
  });

  it('builds a compact persona-aware prompt', () => {
    const world = new World({ seed: 42 });
    const a = world.residents.find((r) => r.id === 'mara')!;
    const b = world.residents.find((r) => r.id === 'theo')!;
    const result = generateFallbackConversation(a, b, { now: 480, weather: 'clear', festival: false }, new Rng(3));
    const messages = buildDialoguePrompt({
      event: {
        id: 'evt_x',
        at: 480,
        type: 'conversation',
        title: result.title,
        text: result.summary,
        agentIds: [a.id, b.id],
        tone: 'green',
        dialogue: result.lines,
        source: 'rules',
        topicLabel: result.topicLabel,
      },
      a,
      b,
      fallback: result,
      context: { now: 480, weather: 'clear', festival: false },
      residents: world.residents,
    });
    expect(messages).toHaveLength(2);
    expect(messages[0]!.role).toBe('system');
    expect(messages[0]!.content).toContain('JSON');
    expect(messages[1]!.content).toContain('玛拉');
    expect(messages[1]!.content).toContain('面包师');
    expect(messages[1]!.content).toContain('"speaker"');
  });
});

describe('LlmService with an OpenAI-compatible mock server', () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      if (req.url === '/v1/models') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: [{ id: 'mock-qwen-4b' }] }));
        return;
      }
      if (req.url === '/v1/chat/completions' && req.method === 'POST') {
        let raw = '';
        req.on('data', (chunk) => (raw += chunk));
        req.on('end', () => {
          const body = JSON.parse(raw) as { model: string; messages: unknown[] };
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      model: body.model,
                      lines: [
                        { speaker: 'mara', text: '早上好，今天的可颂刚刚出炉。' },
                        { speaker: 'theo', text: '那我得赶紧去占个靠窗的位置。' },
                      ],
                    }),
                  },
                },
              ],
            }),
          );
        });
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('no port');
    baseUrl = `http://127.0.0.1:${address.port}/v1`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('starts disabled, probes, auto-selects a model and runs queued chats', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'echotown-llm-'));
    const llm = new LlmService({ dataDir: dir });
    expect(llm.getStatus().state).toBe('disabled');
    expect(llm.enqueue('nope', async () => undefined)).toBe(false);

    const status = await llm.configure({ baseUrl, model: '' });
    expect(status.ready).toBe(true);
    expect(status.state).toBe('ready');
    expect(status.model).toBe('mock-qwen-4b');

    let got = '';
    let failed = '';
    expect(
      llm.enqueue('unit', async () => {
        try {
          got = await llm.chat([{ role: 'user', content: 'hello' }]);
        } catch (err) {
          failed = String(err);
          throw err;
        }
      }),
    ).toBe(true);
    await waitFor(() => llm.getStatus().completed === 1);
    expect(failed).toBe('');
    const parsed = parseDialogueResponse(got, { id: 'mara', name: '玛拉', alias: 'Mara' }, { id: 'theo', name: '西奥', alias: 'Theo' });
    expect(parsed).toHaveLength(2);
    expect(parsed![0]!.text).toContain('可颂');
    expect(llm.getStatus().failed).toBe(0);
    expect(llm.getStatus().queued).toBe(0);
    expect(fs.existsSync(path.join(dir, 'llm.json'))).toBe(true);

    const off = await llm.configure({ baseUrl: '' });
    expect(off.state).toBe('disabled');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('records a friendly error when the endpoint is unreachable', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'echotown-llm-bad-'));
    const llm = new LlmService({ dataDir: dir });
    const status = await llm.configure({ baseUrl: 'http://127.0.0.1:9/v1', model: 'whatever' });
    expect(status.ready).toBe(false);
    expect(status.state).toBe('error');
    expect(status.lastError).toBeTruthy();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
