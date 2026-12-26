import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type { Bootstrap, Snapshot, SystemMetrics, WorldEvent } from '../shared/types';
import type { DialogueContext, DialogueResult } from './dialogue';
import { LlmService, buildDialoguePrompt, parseDialogueResponse } from './llm';
import { MetricsSampler } from './metrics';
import { World } from './world';
import type { Resident } from '../shared/types';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, 'data');
const DIST_DIR = path.join(ROOT, 'dist');
const VERSION = '0.1.0';

function loadDotEnv(): void {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadDotEnv();
fs.mkdirSync(DATA_DIR, { recursive: true });

const PORT = Number(process.env.PORT || 8787);
const startedAt = Date.now();
const metrics = new MetricsSampler();
const llm = new LlmService({ dataDir: DATA_DIR });
const eventLogPath = path.join(DATA_DIR, 'events.jsonl');

function newSessionId(): string {
  return `s-${new Date().toISOString().replace(/[:.]/g, '-')}-${Math.random().toString(36).slice(2, 7)}`;
}

let sessionId = newSessionId();
let world: World;

function appendLog(payload: Record<string, unknown>): void {
  try {
    fs.appendFileSync(eventLogPath, `${JSON.stringify(payload)}\n`, 'utf8');
  } catch (error) {
    console.warn('[log] could not append event:', error instanceof Error ? error.message : error);
  }
}

function logWorldEvent(event: WorldEvent, sid: string, update = false): void {
  appendLog({
    kind: update ? 'event_update' : 'event',
    sessionId: sid,
    realAt: new Date().toISOString(),
    event,
  });
}

function enqueueDialogueEnhancement(
  instance: World,
  event: WorldEvent,
  a: Resident,
  b: Resident,
  fallback: DialogueResult,
  context: DialogueContext,
): void {
  if (!llm.getStatus().ready) return;
  const accepted = llm.enqueue(`对话 ${a.name}×${b.name}`, async () => {
    const prompt = buildDialoguePrompt({
      event,
      a,
      b,
      fallback,
      context,
      residents: instance.residents,
    });
    const raw = await llm.chat(prompt, { temperature: 0.85, maxTokens: 280 });
    const lines = parseDialogueResponse(raw, a, b);
    if (!lines) throw new Error('模型输出的对话 JSON 无效');
    if (world !== instance) return; // the town was reset while this job was in flight
    if (!instance.applyLlmDialogue(event.id, lines)) {
      throw new Error('模型输出的说话人或台词格式无效');
    }
  });
  if (!accepted) {
    // Queue full or LLM not ready: the deterministic dialogue remains in place.
  }
}

function createWorld(): World {
  sessionId = newSessionId();
  const sid = sessionId;
  const envSeed = Number(process.env.ECHOTOWN_SEED);
  const seed = Number.isFinite(envSeed) && envSeed > 0 ? envSeed : (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
  const instance = new World({
    seed,
    now: 6 * 60 + 30,
    speed: 1,
    onEvent: (event) => logWorldEvent(event, sid),
  });
  instance.onEventUpdate = (event) => logWorldEvent(event, sid, true);
  instance.onConversation = (event, a, b, result, context) => {
    enqueueDialogueEnhancement(instance, event, a, b, result, context);
  };
  // Let the town wake up for 90 game minutes before the curtain rises at 08:00.
  // This fills the square, gets the bakers to work and warms up the event feed.
  instance.advanceMinutes(90);
  appendLog({
    kind: 'session',
    sessionId: sid,
    realAt: new Date().toISOString(),
    startedAt: Date.now(),
    seed,
    resumedAtGameMinute: instance.now,
  });
  return instance;
}

world = createWorld();
metrics.start(1000);
if (llm.getStatus().configured) {
  void llm.probe().then(() => broadcastSnapshot());
}

let measuredStepsPerSec = 0;
let measuredSnapshotsPerSec = 0;
let stepsInWindow = 0;
let snapshotsInWindow = 0;
let windowStartedAt = performance.now();
let lastLoopAt = performance.now();
let lastBroadcastAt = 0;

function makeSnapshot(): Snapshot {
  return world.toSnapshot({
    metrics: metrics.get() as SystemMetrics,
    llm: llm.getStatus(),
    outputFps: measuredSnapshotsPerSec,
    stepsPerSecond: measuredStepsPerSec,
    uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
  });
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, name: 'EchoTown', version: VERSION, now: world.now, population: world.residents.length });
});

app.get('/api/bootstrap', (_req, res) => {
  const body: Bootstrap = {
    map: world.map,
    snapshot: makeSnapshot(),
    version: VERSION,
    startedAt,
  };
  res.json(body);
});

app.post('/api/speed', (req, res) => {
  const speed = Number(req.body?.speed);
  if (!world.setSpeed(speed)) {
    res.status(400).json({ ok: false, error: 'speed 必须是 0 / 1 / 2 / 4 / 8' });
    return;
  }
  broadcastSnapshot();
  res.json({ ok: true, speed: world.speed });
});

app.post('/api/inject', (req, res) => {
  const type = req.body?.type as 'rain' | 'festival' | 'rumor' | undefined;
  if (!type || !['rain', 'festival', 'rumor'].includes(type)) {
    res.status(400).json({ ok: false, error: '未知的小镇事件' });
    return;
  }
  const targetId = typeof req.body?.targetId === 'string' ? req.body.targetId : undefined;
  const event = world.injectEvent(type, { targetId });
  if (!event) {
    res.status(400).json({ ok: false, error: '找不到要投放流言的对象' });
    return;
  }
  broadcastSnapshot();
  res.json({ ok: true, event });
});

app.post('/api/reset', (req, res) => {
  if (req.body?.confirm !== true) {
    res.status(400).json({ ok: false, error: '重置需要 confirm: true' });
    return;
  }
  appendLog({ kind: 'reset', sessionId, realAt: new Date().toISOString() });
  world = createWorld();
  broadcastSnapshot();
  res.json({ ok: true, snapshot: makeSnapshot() });
});

app.post('/api/llm', async (req, res) => {
  const baseUrl = typeof req.body?.baseUrl === 'string' ? req.body.baseUrl : undefined;
  const model = typeof req.body?.model === 'string' ? req.body.model : undefined;
  const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey : undefined;
  await llm.configure({ baseUrl, model, apiKey });
  broadcastSnapshot();
  res.json({ ok: llm.getStatus().ready, status: llm.getStatus() });
});

app.post('/api/llm/probe', async (_req, res) => {
  await llm.probe();
  broadcastSnapshot();
  res.json({ ok: llm.getStatus().ready, status: llm.getStatus() });
});

app.get('/api/export/events', (_req, res) => {
  if (!fs.existsSync(eventLogPath)) {
    res.status(404).json({ ok: false, error: '还没有事件日志' });
    return;
  }
  res.download(eventLogPath, `echotown-events-${new Date().toISOString().slice(0, 10)}.jsonl`);
});

if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api') && !req.path.startsWith('/ws')) {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
      return;
    }
    next();
  });
} else {
  app.get('/', (_req, res) => {
    res
      .status(200)
      .type('text/plain')
      .send('EchoTown API is running. Start the Vite dev server with "npm run dev", or build the frontend with "npm run build".');
  });
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const clients = new Set<WebSocket>();

wss.on('connection', (socket) => {
  clients.add(socket);
  socket.send(JSON.stringify({ type: 'snapshot', snapshot: makeSnapshot() }));
  socket.on('close', () => clients.delete(socket));
  socket.on('error', () => clients.delete(socket));
});

function broadcastSnapshot(): void {
  if (clients.size === 0) return;
  const payload = JSON.stringify({ type: 'snapshot', snapshot: makeSnapshot() });
  for (const socket of clients) {
    if (socket.readyState === WebSocket.OPEN) socket.send(payload);
  }
}

const LOOP_MS = 50;
setInterval(() => {
  const loopNow = performance.now();
  const dt = loopNow - lastLoopAt;
  lastLoopAt = loopNow;
  stepsInWindow += world.tick(dt);
  if (loopNow - windowStartedAt >= 1000) {
    measuredStepsPerSec = Math.round(stepsInWindow / ((loopNow - windowStartedAt) / 1000));
    measuredSnapshotsPerSec = Math.round(snapshotsInWindow / ((loopNow - windowStartedAt) / 1000));
    stepsInWindow = 0;
    snapshotsInWindow = 0;
    windowStartedAt = loopNow;
  }
  if (loopNow - lastBroadcastAt >= 100) {
    broadcastSnapshot();
    snapshotsInWindow++;
    lastBroadcastAt = loopNow;
  }
}, LOOP_MS);

server.listen(PORT, '127.0.0.1', () => {
  console.log('');
  console.log('  ✦  E C H O T O W N  ·  回声镇');
  console.log('  ─────────────────────────────────────────────');
  console.log(`  小镇入口   http://127.0.0.1:${PORT}`);
  console.log(`  居民       ${world.residents.length} 位   时间：第 1 天 08:00`);
  console.log(`  事件日志   ${eventLogPath}`);
  console.log(`  本地 LLM   ${llm.getStatus().configured ? `${llm.getStatus().baseUrl} (${llm.getStatus().model || 'probe on start'})` : '未配置 · 将使用模板对话'}`);
  console.log('  ─────────────────────────────────────────────');
  console.log('');
});

server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`[EchoTown] 端口 ${PORT} 已被占用，请设置环境变量 PORT 后重试。`);
  } else {
    console.error('[EchoTown] server error:', error);
  }
  process.exitCode = 1;
});

function shutdown(): void {
  metrics.stop();
  for (const socket of clients) socket.close();
  wss.close();
  server.close();
  setTimeout(() => process.exit(0), 150).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
