import fs from 'node:fs';
import path from 'node:path';
import type { DialogueResult, DialogueContext } from './dialogue';
import type { LlmStatus, Resident, WorldEvent } from '../shared/types';

interface StoredConfig {
  baseUrl: string;
  model: string;
  apiKey?: string;
}

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface QueueJob {
  label: string;
  task: () => Promise<void>;
}

const MAX_QUEUE = 12;
const MAX_CONCURRENT = 1;
// The first request after Ollama loads a model can spend 30–60s on cold start.
// A generous first-request timeout avoids throwing away that work; every later
// request on a warm model usually finishes in well under a second.
const DEFAULT_TIMEOUT_MS = 90_000;

function normalizeBaseUrl(value: string): string {
  let v = value.trim().replace(/\/+$/, '');
  v = v.replace(/\/chat\/completions$/i, '');
  return v;
}

function errorText(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === 'AbortError') return '请求超时';
    if (error.name === 'TimeoutError') return '请求超时';
    return error.message;
  }
  return String(error);
}

/**
 * Optional OpenAI-compatible local LLM service.
 *
 * Point it at LM Studio (http://127.0.0.1:1234/v1), Ollama
 * (http://127.0.0.1:11434/v1), llama-server, vLLM, or almost anything else.
 * The town never blocks on a model: it has fallback dialogue, while this
 * queue quietly upgrades recent conversations when the model is ready.
 */
export class LlmService {
  private config: StoredConfig;
  private readonly configPath: string;
  private status: LlmStatus;
  private queue: QueueJob[] = [];
  private active = 0;
  private probeInFlight: Promise<boolean> | null = null;

  constructor(options: { configPath?: string; dataDir?: string } = {}) {
    const dataDir = options.dataDir ?? path.resolve(process.cwd(), 'data');
    const configPath = options.configPath ?? path.join(dataDir, 'llm.json');
    this.configPath = configPath;
    this.config = this.loadConfig();
    this.status = {
      configured: Boolean(this.config.baseUrl),
      ready: false,
      state: this.config.baseUrl ? 'checking' : 'disabled',
      baseUrl: this.config.baseUrl,
      model: this.config.model,
      completed: 0,
      failed: 0,
      queued: 0,
      active: 0,
      lastError: undefined,
      lastLatencyMs: undefined,
      lastCompletedAt: undefined,
    };
  }

  private loadConfig(): StoredConfig {
    let stored: Partial<StoredConfig> = {};
    try {
      if (fs.existsSync(this.configPath)) {
        stored = JSON.parse(fs.readFileSync(this.configPath, 'utf8')) as Partial<StoredConfig>;
      }
    } catch {
      stored = {};
    }
    const baseUrl = normalizeBaseUrl(
      String(stored.baseUrl || process.env.ECHOTOWN_LLM_BASE_URL || ''),
    );
    const model = String(stored.model || process.env.ECHOTOWN_LLM_MODEL || '');
    const apiKey = String(stored.apiKey || process.env.ECHOTOWN_LLM_API_KEY || 'local');
    return { baseUrl, model, apiKey };
  }

  getStatus(): LlmStatus {
    return { ...this.status, queued: this.queue.length, active: this.active };
  }

  getConfig(): StoredConfig {
    return { ...this.config };
  }

  private saveConfig(): void {
    try {
      fs.mkdirSync(path.dirname(this.configPath), { recursive: true });
      fs.writeFileSync(this.configPath, JSON.stringify(this.config, null, 2), 'utf8');
    } catch (error) {
      console.warn('[llm] could not persist config:', errorText(error));
    }
  }

  /** Apply new settings and probe the endpoint. Empty baseUrl disables the LLM. */
  async configure(input: { baseUrl?: string; model?: string; apiKey?: string }): Promise<LlmStatus> {
    if (input.baseUrl !== undefined) this.config.baseUrl = normalizeBaseUrl(input.baseUrl);
    if (input.model !== undefined) this.config.model = input.model.trim();
    if (input.apiKey !== undefined && input.apiKey.trim()) this.config.apiKey = input.apiKey.trim();
    this.status.baseUrl = this.config.baseUrl;
    this.status.model = this.config.model;
    this.status.configured = Boolean(this.config.baseUrl);
    this.status.lastError = undefined;
    this.saveConfig();
    if (!this.config.baseUrl) {
      this.status.ready = false;
      this.status.state = 'disabled';
      return this.getStatus();
    }
    await this.probe();
    return this.getStatus();
  }

  /** Probe baseUrl/models and optionally fill in the first available model. */
  async probe(): Promise<boolean> {
    if (this.probeInFlight) return this.probeInFlight;
    this.probeInFlight = this.doProbe().finally(() => {
      this.probeInFlight = null;
    });
    return this.probeInFlight;
  }

  private async doProbe(): Promise<boolean> {
    if (!this.config.baseUrl) {
      this.status.state = 'disabled';
      this.status.ready = false;
      this.status.configured = false;
      return false;
    }
    this.status.state = 'checking';
    this.status.ready = false;
    this.status.lastError = undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch(`${this.config.baseUrl}/models`, {
        headers: this.authHeaders(),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
      const payload = (await response.json()) as { data?: Array<{ id?: string }> };
      const ids = (payload.data ?? []).map((m) => m.id).filter((id): id is string => Boolean(id));
      if (!this.config.model && ids.length > 0) {
        this.config.model = ids[0]!;
        this.status.model = this.config.model;
        this.saveConfig();
      }
      if (!this.config.model) throw new Error('已连接服务，但没有找到可用模型，请填写模型 ID');
      this.status.ready = true;
      this.status.state = 'ready';
      this.status.configured = true;
      this.status.lastError = undefined;
      return true;
    } catch (error) {
      this.status.ready = false;
      this.status.state = 'error';
      this.status.configured = true;
      this.status.lastError = errorText(error);
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  private authHeaders(): Record<string, string> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.config.apiKey) headers.Authorization = `Bearer ${this.config.apiKey}`;
    return headers;
  }

  /** Low-level OpenAI-compatible chat completion. */
  async chat(
    messages: ChatMessage[],
    options: { temperature?: number; maxTokens?: number; timeoutMs?: number } = {},
  ): Promise<string> {
    if (!this.config.baseUrl || !this.config.model) throw new Error('LLM 尚未配置');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    const started = performance.now();
    try {
      const body = {
        model: this.config.model,
        messages,
        temperature: options.temperature ?? 0.8,
        max_tokens: options.maxTokens ?? 320,
        stream: false,
      };
      const response = await fetch(`${this.config.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: this.authHeaders(),
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 240);
        throw new Error(`HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
      }
      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = payload.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || content.trim().length === 0) {
        throw new Error('模型返回了空内容');
      }
      this.status.lastLatencyMs = Math.round(performance.now() - started);
      return content;
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Queue background work with a hard pending cap. Returns false when the
   * model is not ready or too many jobs are already waiting.
   */
  enqueue(label: string, task: () => Promise<void>): boolean {
    if (!this.status.ready) return false;
    if (this.queue.length + this.active >= MAX_QUEUE) return false;
    this.queue.push({ label, task });
    this.pump();
    return true;
  }

  private pump(): void {
    while (this.active < MAX_CONCURRENT && this.queue.length > 0) {
      const job = this.queue.shift()!;
      this.active++;
      void this.runJob(job);
    }
  }

  private async runJob(job: QueueJob): Promise<void> {
    const started = performance.now();
    try {
      await job.task();
      this.status.completed++;
      this.status.lastCompletedAt = Date.now();
      this.status.lastLatencyMs = Math.round(performance.now() - started);
      this.status.lastError = undefined;
    } catch (error) {
      this.status.failed++;
      this.status.lastError = `${job.label}: ${errorText(error)}`.slice(0, 240);
    } finally {
      this.active--;
      this.pump();
    }
  }

  get pending(): number {
    return this.queue.length + this.active;
  }
}

export interface DialoguePromptInput {
  event: WorldEvent;
  a: Resident;
  b: Resident;
  fallback: DialogueResult;
  context: DialogueContext;
  residents: Resident[];
}

function clockLabel(now: number): string {
  const m = Math.floor(((now % 1440) + 1440) % 1440);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function personaBrief(r: Resident, eventId: string): Record<string, unknown> {
  const recent = r.memories
    .filter((m) => m.eventId !== eventId)
    .slice(-3)
    .map((m) => m.text);
  return {
    id: r.id,
    name: r.name,
    role: r.role,
    traits: r.traits,
    bio: r.bio,
    mood: r.mood,
    thought: r.thought,
    recentMemories: recent,
  };
}

export function buildDialoguePrompt(input: DialoguePromptInput): ChatMessage[] {
  const { event, a, b, fallback, context } = input;
  const rel = a.relationships[b.id];
  const scene = {
    time: clockLabel(context.now),
    day: Math.floor(context.now / 1440) + 1,
    weather: context.weather === 'rain' ? '下雨' : '晴朗',
    festival: context.festival ? '星光节正在星环广场举行' : null,
    venue: event.venueId,
    topic: fallback.topicLabel,
    fallbackLines: fallback.lines.map((l) => ({ speaker: l.speakerId, text: l.text })),
    relationship: rel ? { affinity: rel.affinity, familiarity: rel.familiarity } : null,
  };
  const payload = {
    scene,
    residents: [personaBrief(a, event.id), personaBrief(b, event.id)],
    outputFormat: { lines: [{ speaker: `${a.id} 或 ${b.id}`, text: '台词' }] },
  };
  return [
    {
      role: 'system',
      content: [
        '你是擅长写生活流群像剧的中文编剧，正在为模拟小镇游戏《回声镇》改写信居民的即兴对话。',
        '请根据人物设定、当前心情与场景，把给定的一次闲聊改写得更有性格、更有生活气。',
        '规则：',
        '1. 只写 2 到 4 句一来一回的对话，可以自然延续原话题，也可以带出一点新话题。',
        '2. 不要旁白、动作描写、引号、解释；每句不超过 55 个汉字。',
        '3. speaker 字段只能填 given 的 id，不能填名字。',
        '4. 不要提到 AI、模型、提示词、现实品牌或网址；不要有违法、色情、仇恨或伤害他人的内容。',
        '5. 只输出一个合法 JSON 对象，不要 Markdown 代码块。格式：{"lines":[{"speaker":"角色id","text":"台词"}]}',
      ].join('\n'),
    },
    { role: 'user', content: JSON.stringify(payload) },
  ];
}

/**
 * Tolerantly parse the model's JSON. Small local models sometimes wrap the
 * JSON in prose or code fences; we strip those before validating.
 */
export function parseDialogueResponse(
  raw: string,
  a: Pick<Resident, 'id' | 'name' | 'alias'>,
  b: Pick<Resident, 'id' | 'name' | 'alias'>,
): Array<{ speakerId: string; text: string }> | null {
  let text = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try {
      parsed = JSON.parse(text.slice(start, end + 1));
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const record = parsed as Record<string, unknown>;
  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(record.lines)
      ? record.lines
      : Array.isArray(record.dialogue)
        ? record.dialogue
        : Array.isArray(record.messages)
          ? record.messages
          : null;
  if (!list) return null;

  const resolve = (rawSpeaker: unknown): string | null => {
    if (typeof rawSpeaker !== 'string') return null;
    const s = rawSpeaker.trim();
    const sl = s.toLowerCase();
    if (s === a.id || sl === a.name.toLowerCase() || sl === a.alias.toLowerCase() || sl === 'a') return a.id;
    if (s === b.id || sl === b.name.toLowerCase() || sl === b.alias.toLowerCase() || sl === 'b') return b.id;
    return null;
  };

  const lines: Array<{ speakerId: string; text: string }> = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const speakerId = resolve(rec.speaker ?? rec.speakerId ?? rec.id ?? rec.role ?? rec.name);
    const rawText = rec.text ?? rec.content ?? rec.line ?? rec.dialogue;
    if (!speakerId || typeof rawText !== 'string') continue;
    const clean = rawText.replace(/^["“”]+|["“”]+$/g, '').replace(/\s+/g, ' ').trim();
    if (clean.length < 1 || clean.length > 180) continue;
    lines.push({ speakerId, text: clean });
  }
  if (lines.length < 2 || lines.length > 8) return null;
  return lines;
}
