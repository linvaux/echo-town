import type { Resident } from '../../shared/types';
import { moodInfo } from '../utils';

interface Props {
  residents: Resident[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function ResidentList({ residents, selectedId, onSelect }: Props) {
  return (
    <section className="panel resident-panel" aria-label="居民图鉴">
      <div className="panel-heading">
        <div>
          <div className="eyebrow">RESIDENTS</div>
          <h2 className="panel-title">居民图鉴</h2>
        </div>
        <span className="count-badge">
          <i className="live-dot" /> {residents.length} 位
        </span>
      </div>
      <div className="resident-list">
        {residents.map((r) => {
          const selected = r.id === selectedId;
          const mood = moodInfo(r.mood);
          return (
            <button
              type="button"
              key={r.id}
              className={`resident-row ${selected ? 'is-selected' : ''}`}
              onClick={() => onSelect(r.id)}
              aria-pressed={selected}
              aria-label={`${r.name}，${r.role}，${r.status.label}`}
              title={r.bio}
            >
              <span
                className="avatar resident-avatar"
                style={{ background: `linear-gradient(145deg, ${r.color}, ${r.colorDark})` }}
              >
                {r.icon}
              </span>
              <span className="resident-row-copy">
                <span className="resident-row-top">
                  <span className="resident-row-name">{r.name}</span>
                  <span className="resident-row-role">{r.role}</span>
                </span>
                <span className="resident-row-status">
                  <span className="status-mini-icon">{r.status.icon}</span>
                  {r.status.label}
                </span>
              </span>
              <span className="resident-row-mood" title={`心情：${mood.label}`}>
                {mood.emoji}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
