import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  Bootstrap,
  DialogueMessage,
  MorningLetter,
  PlayerChoiceOutcome,
  PlayerDialogueSession,
  CropId,
  Snapshot,
  SystemMetrics,
  WorldEvent,
} from '../shared/types';
import type { DialogueContext, DialogueResult } from './dialogue';
import { LlmService, buildDialoguePrompt, parseDialogueResponse } from './llm';
import { MetricsSampler } from './metrics';
import { World, type WorldSave } from './world';
import type { Resident } from '../shared/types';
import {
  buildFallbackPlayerReply,
  buildFallbackPlayerDialogue,
  buildPlayerDialoguePrompt,
  buildPlayerReplyPrompt,
  parsePlayerDialogueResponse,
  parsePlayerReplyResponse,
  type PlayerDialoguePack,
} from './player-dialogue';
import { buildFallbackMorningLetter, buildMorningLetterPrompt, parseMorningLetterReply } from './morning-letter';
import { inSleepWindow, minuteOfDay } from './planner';
import { SEED_BY_ID } from './residents';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = process.env.ECHOTOWN_DATA_DIR ? path.resolve(process.env.ECHOTOWN_DATA_DIR) : path.join(ROOT, 'data');
const DIST_DIR = path.join(ROOT, 'dist');
const VERSION = '0.4.0';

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
const savePath = path.join(DATA_DIR, 'save.json');

interface StoredPlayerSession {
  session: PlayerDialogueSession;
  chosenChoiceId: string | null;
  transcript: DialogueMessage[];
}

const playerSessions = new Map<string, StoredPlayerSession>();
let playerSessionSeq = 0;
const PLAYER_INTERACT_RANGE = 2.6;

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

function readSave(): WorldSave | null {
  try {
    if (!fs.existsSync(savePath)) return null;
    const raw = JSON.parse(fs.readFileSync(savePath, 'utf8')) as Partial<WorldSave>;
    if (raw.version === 1 && raw.player && Array.isArray(raw.residents) && raw.residents.length > 0) {
      return raw as WorldSave;
    }
  } catch (error) {
    console.warn('[save] could not read save.json:', error instanceof Error ? error.message : error);
  }
  return null;
}

function saveWorld(): void {
  try {
    fs.writeFileSync(savePath, JSON.stringify(world.toSave()), 'utf8');
  } catch (error) {
    console.warn('[save] could not write save.json:', error instanceof Error ? error.message : error);
  }
}

function createWorld(loadFromDisk = false): World {
  sessionId = newSessionId();
  const sid = sessionId;
  playerSessions.clear();
  const saved = loadFromDisk ? readSave() : null;
  const envSeed = Number(process.env.ECHOTOWN_SEED);
  const seed = Number.isFinite(envSeed) && envSeed > 0 ? envSeed : (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
  const instance = saved
    ? new World({ save: saved, onEvent: (event) => logWorldEvent(event, sid) })
    : new World({
        seed,
        now: 6 * 60 + 30,
        speed: 1,
        onEvent: (event) => logWorldEvent(event, sid),
      });
  instance.onEventUpdate = (event) => logWorldEvent(event, sid, true);
  instance.onConversation = (event, a, b, result, context) => {
    enqueueDialogueEnhancement(instance, event, a, b, result, context);
  };
  if (!saved) {
    // Let the town wake up for 90 game minutes before the curtain rises at 08:00.
    // This fills the square, gets the bakers to work and warms up the event feed.
    instance.advanceMinutes(90);
  }
  appendLog({
    kind: 'session',
    sessionId: sid,
    realAt: new Date().toISOString(),
    startedAt: Date.now(),
    seed: instance.seed,
    resumedAtGameMinute: instance.now,
    resumedFromSave: Boolean(saved),
  });
  return instance;
}

world = createWorld(true);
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
    res.status(400).json({ ok: false, error: 'speed 必须是 0 / 1 / 2 / 4 / 8 / 32' });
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

app.post('/api/player/interact', async (req, res) => {
  const residentId = typeof req.body?.residentId === 'string' ? req.body.residentId : '';
  const resident = world.residents.find((r) => r.id === residentId);
  if (!resident) {
    res.status(404).json({ ok: false, error: '找不到这位居民' });
    return;
  }
  if (world.playerDistanceTo(residentId) > PLAYER_INTERACT_RANGE) {
    res.status(400).json({ ok: false, error: `离${resident.name}太远了，走近一点再聊吧` });
    return;
  }
  const seed = SEED_BY_ID[residentId];
  if (resident.intent?.action === 'sleep' || (seed && inSleepWindow(seed, minuteOfDay(world.now)))) {
    res.status(409).json({ ok: false, error: `${resident.name}正在熟睡，还是别打扰TA了。` });
    return;
  }

  let pack: PlayerDialoguePack = buildFallbackPlayerDialogue(world, resident);
  let source: 'rules' | 'llm' = 'rules';
  if (llm.getStatus().ready) {
    try {
      const raw = await llm.chat(buildPlayerDialoguePrompt(world, resident), {
        temperature: 0.76,
        maxTokens: 460,
        timeoutMs: 15_000,
      });
      const parsed = parsePlayerDialogueResponse(raw);
      if (parsed) {
        pack = parsed;
        source = 'llm';
      } else {
        console.warn(
          `[player-dialogue] invalid LLM JSON for ${resident.name}; using fallback. Raw: ${raw.slice(0, 500)}`,
        );
      }
    } catch (error) {
      console.warn(
        `[player-dialogue] LLM unavailable for ${resident.name}:`,
        error instanceof Error ? error.message : error,
      );
    }
  }

  const id = `pd-${Date.now().toString(36)}-${++playerSessionSeq}`;
  const session: PlayerDialogueSession = {
    id,
    residentId,
    greeting: pack.greeting,
    choices: pack.choices.map((choice, index) => ({ ...choice, id: `c${index}` })),
    source,
  };
  const transcript: DialogueMessage[] = [{ speaker: 'npc', text: pack.greeting }];
  playerSessions.set(id, { session, chosenChoiceId: null, transcript });
  while (playerSessions.size > 64) {
    const first = playerSessions.keys().next().value;
    if (first === undefined) break;
    playerSessions.delete(first);
  }
  res.json({ ok: true, session, transcript });
});

app.post('/api/player/choose', (req, res) => {
  const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
  const choiceId = typeof req.body?.choiceId === 'string' ? req.body.choiceId : '';
  const stored = playerSessions.get(sessionId);
  if (!stored) {
    res.status(404).json({ ok: false, error: '这段对话已经飘走了，再和TA打个招呼吧。' });
    return;
  }
  if (stored.chosenChoiceId) {
    res.status(409).json({ ok: false, error: '这句话已经说过了。' });
    return;
  }
  const choice = stored.session.choices.find((c) => c.id === choiceId);
  if (!choice) {
    res.status(400).json({ ok: false, error: '没有这个对话选项。' });
    return;
  }
  try {
    const outcome: PlayerChoiceOutcome = world.recordPlayerInteraction(stored.session.residentId, {
      text: choice.text,
      reply: choice.reply,
      topic: choice.topic,
      affinity: choice.affinity,
      familiarity: choice.familiarity,
    });
    stored.chosenChoiceId = choiceId;
    stored.transcript.push(
      { speaker: 'player', text: choice.text },
      { speaker: 'npc', text: choice.reply },
    );
    saveWorld();
    broadcastSnapshot();
    res.json({ ok: true, outcome, transcript: stored.transcript });
  } catch (error) {
    res.status(400).json({ ok: false, error: error instanceof Error ? error.message : '对话没有成功。' });
  }
});

app.post('/api/player/dialogue/say', async (req, res) => {
  const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
  const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  const stored = playerSessions.get(sessionId);
  if (!stored) {
    res.status(404).json({ ok: false, error: '这段对话已经飘走了，再和TA打个招呼吧。' });
    return;
  }
  if (!stored.chosenChoiceId) {
    res.status(409).json({ ok: false, error: '先从三个回应里选一句，再接着说点什么吧。' });
    return;
  }
  if (rawText.length < 1) {
    res.status(400).json({ ok: false, error: '想说什么，先写下来吧。' });
    return;
  }
  const text = rawText.slice(0, 220);
  const resident = world.residents.find((r) => r.id === stored.session.residentId);
  if (!resident) {
    res.status(404).json({ ok: false, error: '找不到这位居民' });
    return;
  }
  const history: DialogueMessage[] = [...stored.transcript, { speaker: 'player', text }];
  let pack = buildFallbackPlayerReply(world, resident);
  let source: 'llm' | 'rules' = 'rules';
  if (llm.getStatus().ready) {
    try {
      const raw = await llm.chat(buildPlayerReplyPrompt(world, resident, history), {
        temperature: 0.8,
        maxTokens: 240,
        timeoutMs: 15_000,
      });
      const parsed = parsePlayerReplyResponse(raw);
      if (parsed) {
        pack = parsed;
        source = 'llm';
      } else {
        console.warn(
          `[player-dialogue] invalid free-reply JSON for ${resident.name}; using fallback. Raw: ${raw.slice(0, 400)}`,
        );
      }
    } catch (error) {
      console.warn(
        `[player-dialogue] LLM unavailable for free reply to ${resident.name}:`,
        error instanceof Error ? error.message : error,
      );
    }
  }
  try {
    const outcome: PlayerChoiceOutcome = {
      ...world.recordPlayerInteraction(resident.id, {
        text,
        reply: pack.reply,
        topic: '自由交谈',
        affinity: pack.affinity,
        familiarity: pack.familiarity,
      }),
      source,
    };
    stored.transcript.push(
      { speaker: 'player', text },
      { speaker: 'npc', text: pack.reply },
    );
    if (stored.transcript.length > 24) stored.transcript = stored.transcript.slice(-24);
    saveWorld();
    broadcastSnapshot();
    res.json({ ok: true, outcome, transcript: stored.transcript });
  } catch (error) {
    res.status(400).json({ ok: false, error: error instanceof Error ? error.message : '这句话没有说出口。' });
  }
});

async function composeMorningLetter(): Promise<MorningLetter> {
  const fallback = buildFallbackMorningLetter(world);
  if (!llm.getStatus().ready) return fallback;
  const sender = world.residents.find((resident) => resident.id === fallback.senderId);
  if (!sender) return fallback;
  try {
    const raw = await llm.chat(buildMorningLetterPrompt(world, sender), {
      temperature: 0.82,
      maxTokens: 220,
      timeoutMs: 8000,
    });
    const text = parseMorningLetterReply(raw);
    if (!text) {
      console.warn(`[morning-letter] invalid letter JSON for ${sender.name}; using fallback. Raw: ${raw.slice(0, 300)}`);
      return fallback;
    }
    return { ...fallback, text, source: 'llm' };
  } catch (error) {
    console.warn(
      '[morning-letter] LLM unavailable; using fallback:',
      error instanceof Error ? error.message : error,
    );
    return fallback;
  }
}

app.post('/api/player/sleep', async (req, res) => {
  if (req.body?.confirm !== true) {
    res.status(400).json({ ok: false, error: '休息需要 confirm: true' });
    return;
  }
  playerSessions.clear();
  const result = world.sleepToNextMorning();
  const letter = await composeMorningLetter();
  world.player.morningLetter = letter;
  saveWorld();
  broadcastSnapshot();
  res.json({ ok: true, snapshot: makeSnapshot(), day: result.day, task: result.task, letter });
});

function runGardenAction(res: Response, action: () => string): void {
  try {
    const message = action();
    saveWorld();
    broadcastSnapshot();
    res.json({ ok: true, snapshot: makeSnapshot(), message });
  } catch (error) {
    res.status(400).json({ ok: false, error: error instanceof Error ? error.message : '小院现在有点忙。' });
  }
}

app.post('/api/player/garden/plant', (req, res) => {
  runGardenAction(res, () =>
    world.plantCrop(String(req.body?.plotId ?? ''), String(req.body?.cropId ?? '') as CropId),
  );
});

app.post('/api/player/garden/water', (req, res) => {
  const plotId = typeof req.body?.plotId === 'string' ? req.body.plotId : undefined;
  runGardenAction(res, () => world.waterGarden(plotId));
});

app.post('/api/player/garden/harvest', (req, res) => {
  runGardenAction(res, () => world.harvestPlot(String(req.body?.plotId ?? '')));
});

app.post('/api/player/garden/buy', (req, res) => {
  runGardenAction(res, () =>
    world.buySeed(String(req.body?.cropId ?? '') as CropId, Number(req.body?.quantity ?? 1)),
  );
});

app.post('/api/player/garden/sell', (req, res) => {
  runGardenAction(res, () =>
    world.sellProduce(String(req.body?.cropId ?? '') as CropId, Boolean(req.body?.all)),
  );
});

app.post('/api/player/garden/sell-all', (req, res) => {
  runGardenAction(res, () => world.sellAllProduce());
});

app.post('/api/player/garden/unlock', (req, res) => {
  runGardenAction(res, () => world.unlockPlot(String(req.body?.plotId ?? '')));
});

app.post('/api/player/garden/fulfill', (_req, res) => {
  runGardenAction(res, () => world.fulfillGardenOrder());
});

app.post('/api/reset', (req, res) => {
  if (req.body?.confirm !== true) {
    res.status(400).json({ ok: false, error: '重置需要 confirm: true' });
    return;
  }
  appendLog({ kind: 'reset', sessionId, realAt: new Date().toISOString() });
  world = createWorld(false);
  saveWorld();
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
  socket.on('message', (raw) => {
    try {
      const message = JSON.parse(String(raw)) as { type?: string; dx?: number; dy?: number };
      if (message.type === 'player_input') {
        world.setPlayerInput(Number(message.dx ?? 0), Number(message.dy ?? 0));
      }
    } catch {
      // Ignore malformed client frames.
    }
  });
  socket.on('close', () => {
    clients.delete(socket);
    world.setPlayerInput(0, 0);
  });
  socket.on('error', () => {
    clients.delete(socket);
    world.setPlayerInput(0, 0);
  });
});

function broadcastSnapshot(): void {
  if (clients.size === 0) return;
  const payload = JSON.stringify({ type: 'snapshot', snapshot: makeSnapshot() });
  for (const socket of clients) {
    if (socket.readyState === WebSocket.OPEN) socket.send(payload);
  }
}

const LOOP_MS = 50;
let lastAutosaveAt = performance.now();
setInterval(() => {
  const loopNow = performance.now();
  const dt = loopNow - lastLoopAt;
  lastLoopAt = loopNow;
  stepsInWindow += world.tick(dt);
  world.updatePlayer(dt);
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
  if (loopNow - lastAutosaveAt >= 3000) {
    saveWorld();
    lastAutosaveAt = loopNow;
  }
}, LOOP_MS);

server.listen(PORT, '127.0.0.1', () => {
  console.log('');
  console.log('  ✦  E C H O T O W N  ·  回声镇');
  console.log('  ─────────────────────────────────────────────');
  console.log(`  小镇入口   http://127.0.0.1:${PORT}`);
  const startDay = Math.floor(world.now / 1440) + 1;
  const startHour = String(Math.floor(((world.now % 1440) + 1440) % 1440 / 60)).padStart(2, '0');
  const startMinute = String(Math.floor(world.now % 60)).padStart(2, '0');
  console.log(`  居民       ${world.residents.length} 位   ${world.player.name}（${world.player.title}）  第 ${startDay} 天 ${startHour}:${startMinute}`);
  console.log(`  事件日志   ${eventLogPath}`);
  console.log(`  自动存档   ${savePath}`);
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
  saveWorld();
  metrics.stop();
  for (const socket of clients) socket.close();
  wss.close();
  server.close();
  setTimeout(() => process.exit(0), 150).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
