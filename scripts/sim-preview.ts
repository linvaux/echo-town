import { World } from '../server/world';
import type { LlmStatus, SystemMetrics } from '../shared/types';

const world = new World({ seed: 42 });
const start = world.debugSummary();
console.log('initial', JSON.stringify(start).slice(0, 420));
world.advanceMinutes(120);
const summary = world.debugSummary();
console.log(
  JSON.stringify(
    {
      now: summary.now,
      conversations: summary.conversations,
      events: summary.events,
      newspapers: summary.newspapers,
      residents: (summary.residents as Array<{ id: string; place: string; action: string; needs: Record<string, number> }>).map(
        (r) => ({ id: r.id, place: r.place, action: r.action, hunger: r.needs.hunger, energy: r.needs.energy }),
      ),
    },
    null,
    1,
  ).slice(0, 8000),
);

const metrics: SystemMetrics = {
  cpuPercent: 0,
  processCpuPercent: 0,
  ramUsedGB: 0,
  ramTotalGB: 0,
  processRamMB: 0,
  gpuUtil: null,
  vramUsedMB: null,
  vramTotalMB: null,
  gpuTempC: null,
  gpuPowerW: null,
  sampledAt: Date.now(),
};
const llm: LlmStatus = {
  configured: false,
  ready: false,
  state: 'disabled',
  baseUrl: '',
  model: '',
  completed: 0,
  failed: 0,
  queued: 0,
  active: 0,
};
const snap = world.toSnapshot({ metrics, llm, outputFps: 0, stepsPerSecond: 0, uptimeSeconds: 0 });
console.log(
  'events sample:',
  snap.events
    .slice(-6)
    .map((e) => `${Math.floor(e.at / 1440) + 1}D ${String(Math.floor((e.at % 1440) / 60)).padStart(2, '0')}:${String(e.at % 60).padStart(2, '0')} [${e.type}] ${e.title} — ${e.text}`)
    .join('\n'),
);
