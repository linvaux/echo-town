import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Bootstrap, Snapshot, WsMessage } from '../shared/types';
import { api } from './api';
import { EventFeed } from './components/EventFeed';
import { BrandMark, Header } from './components/Header';
import { NewspaperModal, SettingsModal } from './components/Modals';
import { PerformancePanel } from './components/PerformancePanel';
import { ResidentDetail } from './components/ResidentDetail';
import { ResidentList } from './components/ResidentList';
import { TownCanvas } from './components/TownCanvas';
import { eventIcon, formatEventTime } from './utils';

type ModalKind = 'newspaper' | 'settings' | null;
type ToastKind = 'info' | 'error';

interface ToastState {
  id: number;
  text: string;
  kind: ToastKind;
}

export default function App() {
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [modal, setModal] = useState<ModalKind>(null);
  const [speedBusy, setSpeedBusy] = useState(false);
  const [injecting, setInjecting] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [lastSeenPaperCount, setLastSeenPaperCount] = useState(0);
  const lastNonZeroSpeed = useRef(1);
  const toastTimer = useRef<number | null>(null);
  const bootStarted = useRef(false);

  const showToast = useCallback((text: string, kind: ToastKind = 'info') => {
    setToast({ id: Date.now(), text, kind });
    if (toastTimer.current != null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3600);
  }, []);

  // Initial state fetch.
  useEffect(() => {
    if (bootStarted.current) return;
    bootStarted.current = true;
    let cancelled = false;
    api
      .bootstrap()
      .then((data) => {
        if (cancelled) return;
        setBootstrap(data);
        setSnapshot(data.snapshot);
        setLastSeenPaperCount(data.snapshot.newspapers.length);
        const preferred = data.snapshot.residents.find((r) => r.id === 'iris') ?? data.snapshot.residents[0];
        setSelectedId(preferred?.id ?? null);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current != null) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  // Real-time snapshot stream with simple auto-reconnect.
  const hasBootstrap = bootstrap != null;
  useEffect(() => {
    if (!hasBootstrap) return undefined;
    let stopped = false;
    let socket: WebSocket | null = null;
    let retryTimer: number | null = null;
    const connect = () => {
      if (stopped) return;
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      socket = new WebSocket(`${proto}://${window.location.host}/ws`);
      socket.onopen = () => setConnected(true);
      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data)) as WsMessage;
          if (message.type === 'snapshot') setSnapshot(message.snapshot);
        } catch {
          // Ignore a malformed frame; the next snapshot will arrive in 100 ms.
        }
      };
      socket.onerror = () => {
        // onclose will schedule the reconnect.
      };
      socket.onclose = () => {
        setConnected(false);
        if (!stopped) retryTimer = window.setTimeout(connect, 1400);
      };
    };
    connect();
    return () => {
      stopped = true;
      if (retryTimer != null) window.clearTimeout(retryTimer);
      socket?.close();
    };
  }, [hasBootstrap]);

  // Keep a valid selected resident after a reset, or if the player clicks
  // someone who is no longer present.
  useEffect(() => {
    if (!snapshot) return;
    if (!selectedId || !snapshot.residents.some((r) => r.id === selectedId)) {
      const fallback = snapshot.residents.find((r) => r.id === 'iris') ?? snapshot.residents[0];
      setSelectedId(fallback?.id ?? null);
    }
  }, [snapshot, selectedId]);

  const paperCount = snapshot?.newspapers.length ?? 0;
  useEffect(() => {
    if (modal === 'newspaper') setLastSeenPaperCount(paperCount);
  }, [modal, paperCount]);

  useEffect(() => {
    if (snapshot) {
      const speed = snapshot.speed;
      if (speed > 0) lastNonZeroSpeed.current = speed;
    }
  }, [snapshot?.speed]);

  const handleSpeed = useCallback(
    async (speed: number) => {
      if (!snapshot || speedBusy) return;
      setSpeedBusy(true);
      try {
        const result = await api.setSpeed(speed);
        setSnapshot((previous) => (previous ? { ...previous, speed: result.speed } : previous));
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), 'error');
      } finally {
        setSpeedBusy(false);
      }
    },
    [snapshot, speedBusy, showToast],
  );

  // Keyboard: Space toggles pause/resume, digits jump to a speed.
  useEffect(() => {
    if (modal || !snapshot) return undefined;
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (event.code === 'Space') {
        event.preventDefault();
        void handleSpeed(snapshot.speed === 0 ? lastNonZeroSpeed.current : 0);
      } else if (['1', '2', '4', '8'].includes(event.key)) {
        void handleSpeed(Number(event.key));
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [modal, snapshot, handleSpeed]);

  const handleNewspaper = () => {
    setModal('newspaper');
    if (snapshot) setLastSeenPaperCount(snapshot.newspapers.length);
  };

  const selectedResident = useMemo(
    () => snapshot?.residents.find((r) => r.id === selectedId) ?? null,
    [snapshot, selectedId],
  );

  async function handleInject(type: 'rain' | 'festival' | 'rumor') {
    if (!snapshot || injecting) return;
    setInjecting(type);
    try {
      const targetId = type === 'rumor' ? selectedId ?? undefined : undefined;
      const result = await api.injectEvent(type, targetId);
      const projectName = targetId ? snapshot.residents.find((r) => r.id === targetId)?.name : undefined;
      const message =
        type === 'rain'
          ? '乌云来了，一场急雨正落向回声镇。'
          : type === 'festival'
            ? '星光节亮灯了，全镇都往星环广场去。'
            : `关于${projectName ?? '某位居民'}的流言，已经在屋檐下打转。`;
      showToast(message);
      if (result.ok === false) throw new Error('小镇没有接受这个事件');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setInjecting(null);
    }
  }

  if (!bootstrap || !snapshot) {
    return (
      <div className="boot-screen">
        <div className="boot-card">
          <BrandMark />
          <div className="boot-title">ECHO TOWN</div>
          <div className="boot-sub">回 声 镇</div>
          {loadError ? (
            <>
              <p className="boot-error">没能把小镇叫醒：{loadError}</p>
              <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
                重试
              </button>
            </>
          ) : (
            <>
              <div className="boot-loading">
                <i />
                <i />
                <i />
              </div>
              <p className="boot-note">正在点亮屋檐下的第一盏灯…</p>
            </>
          )}
        </div>
      </div>
    );
  }

  const latestEvent = snapshot.events.at(-1);
  const hasUnreadPaper = snapshot.newspapers.length > lastSeenPaperCount;
  const map = bootstrap.map;

  return (
    <div className="app-shell">
      <Header
        snapshot={snapshot}
        speedBusy={speedBusy}
        hasUnreadPaper={hasUnreadPaper}
        onSpeed={(speed) => void handleSpeed(speed)}
        onNewspaper={handleNewspaper}
        onSettings={() => setModal('settings')}
      />

      {!connected && <div className="reconnect-banner">正在重新连接小镇广播…</div>}

      <div className="workspace">
        <aside className="left-rail">
          <ResidentList residents={snapshot.residents} selectedId={selectedId} onSelect={setSelectedId} />
          <PerformancePanel snapshot={snapshot} />
        </aside>

        <main className="stage">
          <section className="panel stage-panel">
            <div className="stage-top">
              <div className="stage-title">
                <span className="stage-beacon" />
                星环镇 · 实景
                <span className="stage-day-chip">
                  {snapshot.weather === 'rain' ? '🌧 雨' : snapshot.festivalUntil != null && snapshot.now < snapshot.festivalUntil ? '✨ 星光节' : '☀ 晴'}
                </span>
              </div>
              <div className="stage-hint">点击居民查看档案 <span>·</span> 空格暂停 <span>·</span> 1 / 2 / 4 / 8 调速</div>
            </div>

            <TownCanvas map={map} snapshot={snapshot} selectedId={selectedId} onSelect={setSelectedId} />

            <div className="stage-dock">
              <div className="latest-line" title={latestEvent?.text}>
                <span className="latest-kicker">此刻</span>
                {latestEvent ? (
                  <>
                    <span className="latest-icon">{eventIcon(latestEvent.type)}</span>
                    <span className="latest-time">{formatEventTime(latestEvent.at, snapshot.now)}</span>
                    <span className="latest-title">{latestEvent.title}</span>
                  </>
                ) : (
                  <span className="latest-title">小镇安静地运转着。</span>
                )}
              </div>
              <div className="inject-actions" role="group" aria-label="投放小镇事件">
                <button
                  type="button"
                  className={`inject-btn rain ${injecting === 'rain' ? 'is-busy' : ''}`}
                  onClick={() => void handleInject('rain')}
                  disabled={injecting != null}
                  title="让一场持续三小时的雨落在小镇"
                >
                  🌧 来场雨
                </button>
                <button
                  type="button"
                  className={`inject-btn festival ${injecting === 'festival' ? 'is-busy' : ''}`}
                  onClick={() => void handleInject('festival')}
                  disabled={injecting != null}
                  title="今晚全镇放下手头的事，去广场过节"
                >
                  ✨ 星光节
                </button>
                <button
                  type="button"
                  className={`inject-btn rumor ${injecting === 'rumor' ? 'is-busy' : ''}`}
                  onClick={() => void handleInject('rumor')}
                  disabled={injecting != null}
                  title="在咖啡馆的角落小声说点什么。对象是当前选中的居民。"
                >
                  🗣 放流言
                  {selectedResident && <span> → {selectedResident.name}</span>}
                </button>
              </div>
            </div>
          </section>
        </main>

        <aside className="right-rail">
          <ResidentDetail resident={selectedResident} residents={snapshot.residents} venues={map.venues} />
          <EventFeed snapshot={snapshot} onSelect={setSelectedId} />
        </aside>
      </div>

      {modal === 'newspaper' && (
        <NewspaperModal newspapers={snapshot.newspapers} now={snapshot.now} onClose={() => setModal(null)} />
      )}
      {modal === 'settings' && <SettingsModal snapshot={snapshot} onClose={() => setModal(null)} />}

      {toast && (
        <div key={toast.id} className={`toast ${toast.kind === 'error' ? 'toast-error' : ''}`} role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
}
