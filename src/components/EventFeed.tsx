import type { CSSProperties } from 'react';
import type { Snapshot } from '../../shared/types';
import { TONE_HEX, eventIcon, eventLabel, formatEventTime } from '../utils';

interface Props {
  snapshot: Snapshot;
  onSelect: (id: string) => void;
}

export function EventFeed({ snapshot, onSelect }: Props) {
  const byId = new Map(snapshot.residents.map((r) => [r.id, r]));
  const feed = snapshot.events.slice(-36).reverse();

  return (
    <section className="panel events-panel" aria-label="小镇动态">
      <div className="panel-heading events-heading">
        <div>
          <div className="eyebrow">TOWN WIRE</div>
          <h2 className="panel-title">小镇动态</h2>
        </div>
        <span className="live-badge">
          <i className="live-dot" /> 实时
        </span>
      </div>
      <div className="events-scroll">
        {feed.length === 0 && <p className="muted-note events-empty">小镇还没有新闻，先等一阵风。</p>}
        {feed.map((event) => {
          const tone = TONE_HEX[event.tone] ?? TONE_HEX.muted;
          const style = { '--tone': tone } as CSSProperties;
          const isConversation = event.type === 'conversation' && event.dialogue && event.dialogue.length > 0;
          return (
            <article className={`event-item event-${event.type} ${event.source === 'llm' ? 'is-llm' : ''}`} key={event.id} style={style}>
              <div className="event-meta">
                <span className="event-time">{formatEventTime(event.at, snapshot.now)}</span>
                <span className="event-kind">
                  <span className="event-icon">{eventIcon(event.type)}</span>
                  {eventLabel(event.type)}
                </span>
                {event.source === 'llm' && <span className="source-tag">LLM 润色</span>}
              </div>
              <div className="event-title">{event.title}</div>
              {isConversation ? (
                <div className="event-dialogue">
                  {event.dialogue!.map((line, index) => {
                    const speaker = byId.get(line.speakerId);
                    return (
                      <p key={`${event.id}-${index}`} className="dialogue-line">
                        <button
                          type="button"
                          className="dialogue-speaker"
                          style={{ color: speaker?.color ?? '#f2d69f' }}
                          onClick={() => onSelect(line.speakerId)}
                          title={speaker ? `查看${speaker.name}的档案` : undefined}
                        >
                          {speaker?.name ?? '？'}
                        </button>
                        <span className="dialogue-text">{line.text}</span>
                      </p>
                    );
                  })}
                </div>
              ) : (
                <p className="event-text">{event.text}</p>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
