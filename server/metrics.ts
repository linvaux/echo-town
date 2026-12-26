import os from 'node:os';
import { execFile } from 'node:child_process';
import type { SystemMetrics } from '../shared/types';

interface CpuSample {
  idle: number;
  total: number;
}

function readCpuSample(): CpuSample {
  let idle = 0;
  let total = 0;
  for (const cpu of os.cpus()) {
    const t = cpu.times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.idle + t.irq;
  }
  return { idle, total };
}

function nullableNumber(value: string): number | null {
  const n = Number.parseFloat(value.trim());
  return Number.isFinite(n) ? n : null;
}

/**
 * Lightweight live telemetry for the in-game "engine room" panel.
 * CPU/RAM come from os; NVIDIA data is polled via nvidia-smi when available.
 */
export class MetricsSampler {
  private timer: NodeJS.Timeout | null = null;
  private gpuInFlight = false;
  private prevCpu = readCpuSample();
  private prevProc = process.cpuUsage();
  private prevAt = performance.now();
  private latest: SystemMetrics;

  constructor() {
    this.latest = {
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
    this.sampleLocal();
  }

  start(intervalMs = 1000): void {
    if (this.timer) return;
    this.sampleLocal();
    this.pollGpu();
    this.timer = setInterval(() => {
      this.sampleLocal();
      this.pollGpu();
    }, intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  get(): SystemMetrics {
    return { ...this.latest };
  }

  private sampleLocal(): void {
    const nowPerf = performance.now();
    const cpu = readCpuSample();
    const dIdle = cpu.idle - this.prevCpu.idle;
    const dTotal = cpu.total - this.prevCpu.total;
    const cpuPercent = dTotal > 0 ? Math.max(0, Math.min(100, 100 * (1 - dIdle / dTotal))) : 0;

    const proc = process.cpuUsage(this.prevProc);
    const elapsedMs = Math.max(1, nowPerf - this.prevAt);
    const processCpuPercent = Math.max(0, Math.min(1600, ((proc.user + proc.system) / 1000 / elapsedMs) * 100));
    const mem = process.memoryUsage();
    const totalGB = os.totalmem() / 1024 ** 3;
    const freeGB = os.freemem() / 1024 ** 3;

    this.latest = {
      ...this.latest,
      cpuPercent: Math.round(cpuPercent * 10) / 10,
      processCpuPercent: Math.round(processCpuPercent * 10) / 10,
      ramUsedGB: Math.round((totalGB - freeGB) * 10) / 10,
      ramTotalGB: Math.round(totalGB * 10) / 10,
      processRamMB: Math.round(mem.rss / 1024 / 1024),
      sampledAt: Date.now(),
    };
    this.prevCpu = cpu;
    this.prevProc = process.cpuUsage();
    this.prevAt = nowPerf;
  }

  private pollGpu(): void {
    if (this.gpuInFlight) return;
    this.gpuInFlight = true;
    const args = [
      '--query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw',
      '--format=csv,noheader,nounits',
    ];
    execFile('nvidia-smi', args, { timeout: 1600, windowsHide: true }, (error, stdout) => {
      this.gpuInFlight = false;
      if (error) {
        this.latest = {
          ...this.latest,
          gpuUtil: null,
          vramUsedMB: null,
          vramTotalMB: null,
          gpuTempC: null,
          gpuPowerW: null,
        };
        return;
      }
      const line = stdout.split(/\r?\n/).find((l) => l.trim().length > 0);
      if (!line) return;
      const cols = line.split(',').map((s) => s.trim());
      const gpuUtil = nullableNumber(cols[0] ?? '');
      const vramUsedMB = nullableNumber(cols[1] ?? '');
      const vramTotalMB = nullableNumber(cols[2] ?? '');
      const gpuTempC = nullableNumber(cols[3] ?? '');
      const gpuPowerW = nullableNumber(cols[4] ?? '');
      this.latest = { ...this.latest, gpuUtil, vramUsedMB, vramTotalMB, gpuTempC, gpuPowerW };
    });
  }
}
