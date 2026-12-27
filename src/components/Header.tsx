import type { Snapshot } from '../../shared/types';
import { SPEED_OPTIONS } from '../../shared/types';
import { dayOf, formatClock, remainingLabel, timeWord, weekdayLabel } from '../utils';

interface Props {
  snapshot: Snapshot;
  speedBusy: boolean;
  hasUnreadPaper: boolean;
  gardenReady: number;
  musicOn: boolean;
  musicStarted: boolean;
  rosterOpen: boolean;
  journalOpen: boolean;
  onSpeed: (speed: number) => void;
  onRoster: () => void;
  onJournal: () => void;
  onNewspaper: () => void;
  onGarden: () => void;
  onSleep: () => void;
  onToggleMusic: () => void;
  onSettings: () => void;
}

export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 52 52" aria-hidden="true">
      <defs>
        <linearGradient id="brandBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#243842" />
          <stop offset="1" stopColor="#131e26" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="50" height="50" rx="15" fill="url(#brandBg)" stroke="rgba(240,190,110,.32)" />
      <circle cx="37.5" cy="14" r="5" fill="#f2c777" />
      <circle cx="39" cy="12.5" r="1.3" fill="#fff0bf" opacity=".8" />
      <path d="M8 40V29l8-6v17Z" fill="#e8b26a" />
      <path d="M8 29l8-6 8 6v11H8Z" fill="#f1ca8d" opacity=".92" />
      <path d="M22 40V20l12-7v27Z" fill="#dba35c" />
      <path d="M22 20l12-7 9 7v20H22Z" fill="#f6d69e" />
      <path d="M34 13l9 7-9-3Z" fill="#a56d4c" />
      <rect x="30" y="30" width="6" height="10" rx="1.5" fill="#5c463b" />
      <rect x="35" y="24" width="3" height="4" rx="1" fill="#7bbfb0" />
      <rect x="12" y="32" width="4" height="8" rx="1" fill="#5c463b" />
      <path d="M4 43h44" stroke="#79c9ad" strokeWidth="2" strokeLinecap="round" opacity=".7" />
    </svg>
  );
}

export function Header({
  snapshot,
  speedBusy,
  hasUnreadPaper,
  gardenReady,
  musicOn,
  musicStarted,
  rosterOpen,
  journalOpen,
  onSpeed,
  onRoster,
  onJournal,
  onNewspaper,
  onGarden,
  onSleep,
  onToggleMusic,
  onSettings,
}: Props) {
  const day = dayOf(snapshot.now);
  const weekday = weekdayLabel(Math.floor(snapshot.now / 1440));
  const time = formatClock(snapshot.now);
  const h = (((snapshot.now % 1440) + 1440) % 1440) / 60;
  const weatherIcon =
    snapshot.weather === 'rain' ? '🌧️' : h >= 20 || h < 5 ? '🌙' : h >= 17 ? '🌇' : '☀️';
  const festivalActive = snapshot.festivalUntil != null && snapshot.now < snapshot.festivalUntil;
  const llm = snapshot.llm;
  const llmDotClass = llm.ready ? 'is-online' : llm.state === 'error' ? 'is-error' : llm.state === 'checking' ? 'is-checking' : '';
  const llmLabel = llm.ready ? 'LLM 在线' : llm.state === 'error' ? 'LLM 离线' : '模板叙事';

  return (
    <header className="topbar">
      <div className="brand">
        <BrandMark />
        <div className="brand-copy">
          <div className="brand-name">ECHO TOWN</div>
          <div className="brand-sub">回 声 镇 <span>·</span> A LIVING LITTLE WORLD</div>
        </div>
      </div>

      <div className="time-hud" aria-label={`现在是第 ${day} 天 ${time}`}>
        <div className={`weather-orb weather-${snapshot.weather}`} title={snapshot.weather === 'rain' ? `小雨 · 还剩 ${remainingLabel(snapshot.weatherUntil, snapshot.now)}` : '天气晴朗'}>
          {weatherIcon}
        </div>
        <div className="time-main">
          <div className="time-eyebrow">
            <span>第 {day} 天</span>
            <span className="dot-sep">·</span>
            <span>{weekday}</span>
            <span className="dot-sep">·</span>
            <span>{timeWord(snapshot.now)}</span>
          </div>
          <div className="time-clock">{time}</div>
        </div>
        <div className="time-side">
          <span className={`weather-text ${snapshot.weather === 'rain' ? 'rain' : ''}`}>
            {snapshot.weather === 'rain' ? '小雨' : '晴朗'}
          </span>
          {festivalActive ? (
            <span className="festival-badge">✦ 星光节 · {remainingLabel(snapshot.festivalUntil, snapshot.now)}</span>
          ) : (
            <span className="daylight-note">距明天还有 {remainingLabel((day) * 1440, snapshot.now)}</span>
          )}
        </div>
      </div>

      <div className="header-right">
        <div className="speed-switch" role="group" aria-label="时间流速">
          {SPEED_OPTIONS.map((speed) => (
            <button
              key={speed}
              type="button"
              className={`speed-btn ${snapshot.speed === speed ? 'is-active' : ''} ${speed === 0 ? 'speed-pause' : ''}`}
              onClick={() => onSpeed(speed)}
              disabled={speedBusy}
              aria-pressed={snapshot.speed === speed}
              title={speed === 0 ? '暂停 (空格)' : `${speed} 倍速 (${speed})`}
            >
              {speed === 0 ? '❚❚' : `${speed}×`}
            </button>
          ))}
        </div>
        <div className="header-actions">
          <button
            type="button"
            className={`header-btn toggle-btn ${rosterOpen ? 'is-active' : ''}`}
            onClick={onRoster}
            aria-expanded={rosterOpen}
            title="打开街坊名册"
          >
            <span className="header-btn-icon">👥</span>
            <span>名册</span>
          </button>
          <button
            type="button"
            className={`header-btn toggle-btn ${journalOpen ? 'is-active' : ''}`}
            onClick={onJournal}
            aria-expanded={journalOpen}
            title="打开居民档案与小镇动态"
          >
            <span className="header-btn-icon">📖</span>
            <span>街坊</span>
          </button>
          <button
            type="button"
            className={`header-btn icon-btn music-btn ${musicOn ? 'is-on' : ''} ${musicStarted ? 'is-playing' : ''}`}
            onClick={onToggleMusic}
            aria-pressed={musicOn}
            aria-label={musicOn ? '关闭背景音乐' : '开启背景音乐'}
            title={musicOn ? (musicStarted ? '背景音乐：播放中（点击关闭）' : '点击开启背景音乐') : '背景音乐已关闭（点击开启）'}
          >
            <span className="music-note">♪</span>
          </button>
          <button type="button" className={`header-btn paper-btn ${hasUnreadPaper ? 'has-unread' : ''}`} onClick={onNewspaper} title="小镇日报">
            <span className="header-btn-icon">📰</span>
            <span>日报</span>
            {hasUnreadPaper && <i className="unread-dot" />}
          </button>
          <button
            type="button"
            className={`header-btn garden-btn ${gardenReady > 0 ? 'has-ready' : ''}`}
            onClick={onGarden}
            title={gardenReady > 0 ? `小院里有 ${gardenReady} 份收成等你 (G)` : '打开小满的小院 (G)'}
          >
            <span className="header-btn-icon">🏡</span>
            <span>小院</span>
            {gardenReady > 0 && <i className="garden-ready-badge">{gardenReady}</i>}
          </button>
          <button type="button" className="header-btn rest-btn" onClick={onSleep} title="结束今天，休息到明早">
            <span className="header-btn-icon">☾</span>
            <span>休息</span>
          </button>
          <button
            type="button"
            className="header-btn settings-btn"
            onClick={onSettings}
            title={`小镇与 AI 设置 · ${llmLabel}`}
            aria-label={`小镇与 AI 设置（${llmLabel}）`}
          >
            <i className={`llm-dot ${llmDotClass}`} />
            <span>设置</span>
            <span className="settings-glyph">⚙</span>
          </button>
        </div>
      </div>
    </header>
  );
}
