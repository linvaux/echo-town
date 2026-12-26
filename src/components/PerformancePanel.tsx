import type { Snapshot } from '../../shared/types';

interface Props {
  snapshot: Snapshot;
}

interface BarProps {
  label: string;
  percentValue: number | null;
  valueText: string;
  tone: 'amber' | 'mint' | 'violet' | 'rose';
}

function LoadBar({ label, percentValue, valueText, tone }: BarProps) {
  const pct = percentValue == null ? 0 : Math.max(0, Math.min(100, percentValue));
  return (
    <div className="load-row" title={`${label} ${valueText}`}>
      <span className="load-label">{label}</span>
      <div className="load-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
        <div className={`load-fill tone-${tone}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="load-value">{valueText}</span>
    </div>
  );
}

export function PerformancePanel({ snapshot }: Props) {
  const m = snapshot.metrics;
  const vramPct = m.vramUsedMB != null && m.vramTotalMB ? (m.vramUsedMB / m.vramTotalMB) * 100 : null;
  const ramPct = m.ramTotalGB > 0 ? (m.ramUsedGB / m.ramTotalGB) * 100 : null;
  const llm = snapshot.llm;
  const engineLabel = llm.ready
    ? `LLM 润色 · ${llm.model || '就绪'}`
    : llm.state === 'error'
      ? 'LLM 离线 · 使用模板对话'
      : '模板对话 · 可接入本地 LLM';

  return (
    <section className="panel perf-panel" aria-label="性能压榨仪">
      <div className="panel-heading perf-heading">
        <div>
          <div className="eyebrow">ENGINE ROOM</div>
          <h2 className="panel-title">性能压榨仪</h2>
        </div>
        <span className="perf-live"><i className="live-dot" /> LIVE</span>
      </div>
      <div className="perf-body">
        <LoadBar label="CPU" percentValue={m.cpuPercent} valueText={`${m.cpuPercent.toFixed(0)}%`} tone="amber" />
        <LoadBar label="GPU" percentValue={m.gpuUtil} valueText={m.gpuUtil == null ? '—' : `${m.gpuUtil.toFixed(0)}%`} tone="mint" />
        <LoadBar
          label="显存"
          percentValue={vramPct}
          valueText={m.vramUsedMB != null && m.vramTotalMB != null ? `${(m.vramUsedMB / 1024).toFixed(1)} / ${(m.vramTotalMB / 1024).toFixed(1)}G` : '—'}
          tone="violet"
        />
        <LoadBar
          label="内存"
          percentValue={ramPct}
          valueText={`${m.ramUsedGB.toFixed(1)} / ${m.ramTotalGB.toFixed(1)}G`}
          tone="rose"
        />
        <div className="perf-foot">
          <span>
            {m.gpuTempC != null ? `${m.gpuTempC.toFixed(0)}°C` : '—'} · {m.gpuPowerW != null ? `${m.gpuPowerW.toFixed(0)}W` : '—'}
          </span>
          <span>{snapshot.stats.stepsPerSecond} 步/秒 · {snapshot.stats.outputFps} 帧/秒</span>
        </div>
        <div className={`engine-line ${llm.ready ? 'is-ready' : llm.state === 'error' ? 'is-error' : ''}`}>
          <span className="engine-dot" />
          <span>{engineLabel}</span>
        </div>
      </div>
    </section>
  );
}
