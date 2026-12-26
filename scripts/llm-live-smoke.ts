/**
 * Optional live check: requires Ollama/OpenAI-compatible server configured in EchoTown.
 * Run: npx tsx scripts/llm-live-smoke.ts
 */
const BASE = process.env.ECHOTOWN_URL ?? 'http://127.0.0.1:8787';

async function api(path: string, init?: RequestInit): Promise<any> {
  const response = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!response.ok) throw new Error(`${path} -> ${response.status}: ${await response.text()}`);
  return response.json();
}

const boot = await api('/api/bootstrap');
const initial = boot.snapshot.llm;
console.log('LLM status:', JSON.stringify(initial));
if (!initial.ready) {
  console.error('LLM is not ready. Start Ollama / LM Studio and configure it in EchoTown settings first.');
  process.exit(1);
}

await api('/api/reset', { method: 'POST', body: JSON.stringify({ confirm: true }) });
await api('/api/speed', { method: 'POST', body: JSON.stringify({ speed: 32 }) });
console.log('Reset to day 1 08:00 at 32×; injecting 星光节 to fill the square...');
await api('/api/inject', { method: 'POST', body: JSON.stringify({ type: 'festival' }) });

let peakGpu = 0;
let peakVram = 0;
let peakQueue = 0;
let sawLlmEvent = false;
let lastPrinted = -1;
const start = Date.now();
let snap: any;

for (let i = 0; i < 80; i++) {
  await new Promise((resolve) => setTimeout(resolve, 1200));
  snap = (await api('/api/bootstrap')).snapshot;
  const m = snap.metrics;
  const llm = snap.llm;
  peakGpu = Math.max(peakGpu, m.gpuUtil ?? 0);
  peakVram = Math.max(peakVram, m.vramUsedMB ?? 0);
  peakQueue = Math.max(peakQueue, (llm.queued ?? 0) + (llm.active ?? 0));
  const llmEvents = snap.events.filter((e: any) => e.type === 'conversation' && e.source === 'llm');
  if (llmEvents.length > 0) sawLlmEvent = true;
  if (llm.completed !== lastPrinted || i % 3 === 0) {
    console.log(
      `t+${((Date.now() - start) / 1000).toFixed(1)}s  game=${Math.floor(snap.now / 1440) + 1}D ${String(Math.floor((snap.now % 1440) / 60)).padStart(2, '0')}:${String(Math.floor(snap.now % 60)).padStart(2, '0')}  gpu=${m.gpuUtil ?? '—'}% vram=${m.vramUsedMB ?? '—'}MB  cpu=${m.cpuPercent}%  llm ready=${llm.ready} completed=${llm.completed} failed=${llm.failed} queue=${llm.queued}/${llm.active} last=${llm.lastLatencyMs ?? '—'}ms  llmEvents=${llmEvents.length}`,
    );
    lastPrinted = llm.completed;
  }
  if (llmEvents.length >= 5) break;
}

const llmEvents = snap.events.filter((e: any) => e.type === 'conversation' && e.source === 'llm');
console.log('\n=== summary ===');
console.log(
  JSON.stringify(
    {
      llm: snap.llm,
      peakGpu,
      peakVramMB: peakVram,
      peakQueue,
      llmDialogueEvents: llmEvents.length,
      conversations: snap.stats.conversations,
    },
    null,
    2,
  ),
);

for (const event of llmEvents.slice(-3)) {
  console.log(`\n[${event.title}] (${event.at})`);
  for (const line of event.dialogue ?? []) {
    const who = snap.residents.find((r: any) => r.id === line.speakerId)?.name ?? line.speakerId;
    console.log(`  ${who}: ${line.text}`);
  }
}

if (llmEvents.length < 1) {
  console.error('FAILED: no LLM-enriched dialogue arrived. Check `data/ollama-serve.err.log` and LLM status.');
  process.exit(1);
}
for (const event of llmEvents) {
  if (!event.dialogue || event.dialogue.length < 2) throw new Error('LLM event has fewer than 2 lines');
  for (const line of event.dialogue) {
    if (!event.agentIds.includes(line.speakerId)) throw new Error('LLM speaker id is not a participant');
    if (!line.text?.trim()) throw new Error('empty LLM line');
  }
}
console.log('\nLLM_LIVE_SMOKE_OK');
