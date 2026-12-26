import { useEffect, useState } from 'react';
import type { Resident, VenueInfo } from '../../shared/types';
import {
  MEMORY_ICONS,
  formatClock,
  formatDateTime,
  moodInfo,
  relationshipInfo,
  weekdayLabel,
} from '../utils';
import { Portrait } from './Portrait';

interface Props {
  resident: Resident | null;
  residents: Resident[];
  venues: VenueInfo[];
}

const NEED_ITEMS = [
  { key: 'hunger', label: '饱腹', icon: '🥖', tone: 'amber' },
  { key: 'energy', label: '精力', icon: '⚡', tone: 'mint' },
  { key: 'social', label: '社交', icon: '🫧', tone: 'rose' },
  { key: 'fun', label: '乐趣', icon: '🎈', tone: 'violet' },
] as const;

type Tab = 'relations' | 'memories';

export function ResidentDetail({ resident, residents, venues }: Props) {
  const [tab, setTab] = useState<Tab>('relations');
  useEffect(() => {
    setTab('relations');
  }, [resident?.id]);

  if (!resident) {
    return (
      <section className="panel inspector inspector-empty">
        <div className="empty-art">🏡</div>
        <h3>小镇的灯亮着</h3>
        <p>点击地图上或左侧列表里的任意居民，翻开属于他/她的一页。</p>
      </section>
    );
  }

  const r = resident;
  const mood = moodInfo(r.mood);
  const workplace = r.workVenueId ? venues.find((v) => v.id === r.workVenueId)?.name : null;
  const relations = Object.entries(r.relationships)
    .map(([id, rel]) => ({ rel, other: residents.find((p) => p.id === id) }))
    .filter((x): x is { rel: (typeof r.relationships)[string]; other: Resident } => Boolean(x.other))
    .sort((a, b) => b.rel.affinity + b.rel.familiarity * 0.65 - (a.rel.affinity + a.rel.familiarity * 0.65))
    .slice(0, 5);
  const memories = [...r.memories].reverse();

  return (
    <section className="panel inspector" aria-label={`${r.name}的居民档案`}>
      <div className="inspector-head">
        <Portrait
          figure={{ ...r }}
          className="portrait-inspector"
          expression={r.mood >= 68 ? 'happy' : r.mood < 32 ? 'sad' : 'neutral'}
        />
        <div className="inspector-title">
          <div className="eyebrow">RESIDENT FILE · {r.alias.toUpperCase()}</div>
          <h2>
            {r.name}
            <span className="inspector-alias">{r.alias}</span>
          </h2>
          <div className="inspector-subline">
            <span>{r.role}</span>
            <span className="dot-sep">·</span>
            <span className="mood-chip">
              {mood.emoji} {mood.label}
            </span>
            <span className="mood-score">{r.mood}</span>
          </div>
        </div>
      </div>

      <p className="inspector-bio">{r.bio}</p>

      <div className="trait-chips">
        {r.traits.map((trait) => (
          <span className="trait-chip" key={trait}>
            {trait}
          </span>
        ))}
      </div>

      <div className="status-now">
        <span className="status-now-icon">{r.status.icon}</span>
        <div className="status-now-copy">
          <div className="mini-label">此刻</div>
          <div className="status-now-text">{r.status.label}</div>
        </div>
      </div>

      <div className="needs-grid">
        {NEED_ITEMS.map((item) => {
          const value = Math.max(0, Math.min(100, r.needs[item.key]));
          return (
            <div className="need-item" key={item.key} title={`${item.label} ${Math.round(value)} / 100`}>
              <div className="need-head">
                <span>
                  {item.icon} {item.label}
                </span>
                <span className="need-num">{Math.round(value)}</span>
              </div>
              <div className="need-track">
                <div className={`need-fill tone-${item.tone}`} style={{ width: `${value}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      <div className="thought-box">
        <span className="thought-mark">“</span>
        <p>{r.thought}</p>
      </div>

      <div className="schedule-line">
        <span>🕒 {formatClock(r.workStart)}–{formatClock(r.workEnd)}</span>
        {workplace && <span>@ {workplace}</span>}
        <span>· {weekdayLabel(r.dayOff)}休息</span>
      </div>

      <div className="inspector-tabs" role="tablist" aria-label="居民档案内容">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'relations'}
          className={`tab-btn ${tab === 'relations' ? 'is-active' : ''}`}
          onClick={() => setTab('relations')}
        >
          关系网 <span>{Object.keys(r.relationships).length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'memories'}
          className={`tab-btn ${tab === 'memories' ? 'is-active' : ''}`}
          onClick={() => setTab('memories')}
        >
          记忆碎片 <span>{r.memories.length}</span>
        </button>
      </div>

      {tab === 'relations' ? (
        <div className="relations-list">
          {relations.map(({ other, rel }) => {
            const info = relationshipInfo(rel.affinity, rel.familiarity);
            const positive = rel.affinity >= 0;
            const fillWidth = Math.min(50, Math.abs(rel.affinity) / 2);
            return (
              <div className="relation-row" key={other.id}>
                <span
                  className="relation-avatar"
                  style={{ background: `linear-gradient(145deg, ${other.color}, ${other.colorDark})` }}
                >
                  {other.icon}
                </span>
                <div className="relation-main">
                  <div className="relation-top">
                    <span className="relation-name">{other.name}</span>
                    <span className="relation-label" style={{ color: info.tone }}>
                      {info.label}
                    </span>
                    <span className="relation-score">{rel.affinity > 0 ? '+' : ''}{Math.round(rel.affinity)}</span>
                  </div>
                  <div className="relation-track">
                    <span className="relation-mid" />
                    <span
                      className={`relation-fill ${positive ? 'is-positive' : 'is-negative'}`}
                      style={positive ? { left: '50%', width: `${fillWidth}%` } : { left: `${50 - fillWidth}%`, width: `${fillWidth}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
          {relations.length === 0 && <p className="muted-note">还没有和谁熟络起来。</p>}
        </div>
      ) : (
        <div className="memories-list">
          {memories.map((m) => (
            <div className="memory-item" key={m.id}>
              <span className={`memory-icon kind-${m.kind}`}>{MEMORY_ICONS[m.kind]}</span>
              <div className="memory-copy">
                <div className="memory-meta">
                  <span>{formatDateTime(m.at)}</span>
                  {m.importance >= 3 && <span className="memory-star">✦ 难忘</span>}
                </div>
                <p>{m.text}</p>
              </div>
            </div>
          ))}
          {memories.length === 0 && <p className="muted-note">还是一张白纸，等待今天的故事落笔。</p>}
        </div>
      )}
    </section>
  );
}
