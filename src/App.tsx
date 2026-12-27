import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Bootstrap,
  Resident,
  Snapshot,
  WsMessage,
} from '../shared/types';
import { api } from './api';
import { EchoMusic } from './audio/music';
import { DialogueBox, type DialogueViewState } from './components/DialogueBox';
import { EventFeed } from './components/EventFeed';
import { GardenModal } from './components/GardenModal';
import { BrandMark, Header } from './components/Header';
import { MorningLetterModal, NewspaperModal, SettingsModal, SleepModal } from './components/Modals';
import { ResidentDetail } from './components/ResidentDetail';
import { ResidentList } from './components/ResidentList';
import { TownCanvas } from './components/TownCanvas';
import { eventIcon, formatEventTime } from './utils';
import { CROP_BY_ID } from '../shared/farming';

type ModalKind = 'newspaper' | 'settings' | 'sleep' | 'garden' | 'letter' | null;
type ToastKind = 'info' | 'error';
type CameraMode = 'player' | 'town';

interface ToastState {
  id: number;
  text: string;
  kind: ToastKind;
}

const MOVE_CODES = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);
const INTERACT_RANGE = 2.5;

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
  const [dialogue, setDialogue] = useState<DialogueViewState | null>(null);
  const [cameraMode, setCameraMode] = useState<CameraMode>('player');
  const [sleepBusy, setSleepBusy] = useState(false);
  const [sleepError, setSleepError] = useState<string | null>(null);
  const [musicOn, setMusicOn] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('echotown.music') !== 'off';
    } catch {
      return true;
    }
  });
  const [musicStarted, setMusicStarted] = useState(false);
  const [dayCurtain, setDayCurtain] = useState<{ day: number; ready: number } | null>(null);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [journalOpen, setJournalOpen] = useState(false);
  const [pendingLetter, setPendingLetter] = useState(false);

  const lastNonZeroSpeed = useRef(1);
  const toastTimer = useRef<number | null>(null);
  const bootStarted = useRef(false);
  const socketRef = useRef<WebSocket | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const lastInputRef = useRef({ dx: 0, dy: 0 });
  const dialogueLock = useRef(false);
  const speedBeforeDialogue = useRef(1);
  const musicRef = useRef<EchoMusic | null>(null);
  const musicNoticeShown = useRef(false);
  const dialogueRef = useRef<DialogueViewState | null>(null);
  dialogueRef.current = dialogue;

  const showToast = useCallback((text: string, kind: ToastKind = 'info') => {
    setToast({ id: Date.now(), text, kind });
    if (toastTimer.current != null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3600);
  }, []);

  const selectResident = useCallback((id: string | null) => {
    setSelectedId(id);
    if (id) {
      setRosterOpen(false);
      setJournalOpen(true);
    }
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
    let retryTimer: number | null = null;
    const connect = () => {
      if (stopped) return;
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const socket = new WebSocket(`${proto}://${window.location.host}/ws`);
      socketRef.current = socket;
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
        if (socketRef.current === socket) socketRef.current = null;
        keysRef.current.clear();
        lastInputRef.current = { dx: 0, dy: 0 };
        if (!stopped) retryTimer = window.setTimeout(connect, 1400);
      };
    };
    connect();
    return () => {
      stopped = true;
      if (retryTimer != null) window.clearTimeout(retryTimer);
      if (socketRef.current) {
        socketRef.current.close();
        socketRef.current = null;
      }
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

  const selectedResident = useMemo(
    () => snapshot?.residents.find((r) => r.id === selectedId) ?? null,
    [snapshot, selectedId],
  );

  const nearestTalkable = useMemo(() => {
    if (!snapshot) return null;
    let best: { resident: Resident; distance: number } | null = null;
    for (const resident of snapshot.residents) {
      if (resident.status.key === 'sleep' || resident.moving) continue;
      const distance = Math.hypot(snapshot.player.x - resident.x, snapshot.player.y - resident.y);
      if (distance <= INTERACT_RANGE && (!best || distance < best.distance)) {
        best = { resident, distance };
      }
    }
    return best?.resident ?? null;
  }, [snapshot]);

  const dialogueOpen = dialogue != null;

  // ── Cozy procedural soundtrack ─────────────────────────────────────────────
  const musicNight = snapshot
    ? (() => {
        const hour = (((snapshot.now % 1440) + 1440) % 1440) / 60;
        return hour >= 20 || hour < 6;
      })()
    : false;
  const musicRain = snapshot?.weather === 'rain';
  const musicFestival = snapshot ? snapshot.festivalUntil != null && snapshot.now < snapshot.festivalUntil : false;

  const startMusic = useCallback(async () => {
    const engine = musicRef.current;
    if (!engine || engine.isRunning) return;
    const ok = await engine.start();
    if (ok) {
      setMusicStarted(true);
      if (!musicNoticeShown.current) {
        musicNoticeShown.current = true;
        showToast('♪ 背景音乐已响起，可在右上角随时关闭。');
      }
    }
  }, [showToast]);

  useEffect(() => {
    const engine = new EchoMusic();
    musicRef.current = engine;
    return () => {
      engine.dispose();
      musicRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!dayCurtain) return undefined;
    const timer = window.setTimeout(() => setDayCurtain(null), 1800);
    return () => window.clearTimeout(timer);
  }, [dayCurtain]);

  useEffect(() => {
    if (!dayCurtain && pendingLetter) {
      setPendingLetter(false);
      setModal('letter');
    }
  }, [dayCurtain, pendingLetter]);

  useEffect(() => {
    musicRef.current?.setMood({ night: musicNight, rain: musicRain, festival: musicFestival });
  }, [musicNight, musicRain, musicFestival]);

  useEffect(() => {
    if (!musicOn) {
      musicRef.current?.stop();
      setMusicStarted(false);
      return undefined;
    }
    // Browsers require a user gesture before audio can begin. Arm the first
    // pointer/key interaction, then keep playing until explicitly turned off.
    const arm = () => {
      void startMusic();
    };
    window.addEventListener('pointerdown', arm);
    window.addEventListener('keydown', arm);
    return () => {
      window.removeEventListener('pointerdown', arm);
      window.removeEventListener('keydown', arm);
    };
  }, [musicOn, startMusic]);

  function handleToggleMusic() {
    if (!musicOn) {
      setMusicOn(true);
      try {
        window.localStorage.setItem('echotown.music', 'on');
      } catch {
        // Private browsing may block storage; the toggle still works for this session.
      }
      void startMusic();
      return;
    }
    if (!musicStarted) {
      void startMusic();
      return;
    }
    setMusicOn(false);
    setMusicStarted(false);
    try {
      window.localStorage.setItem('echotown.music', 'off');
    } catch {
      // Ignore storage failures.
    }
    musicRef.current?.stop();
  }

  // ── Player input (sent upstream on the snapshot WebSocket) ─────────────────
  const sendPlayerInput = useCallback((dx: number, dy: number) => {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'player_input', dx, dy }));
    }
  }, []);

  const syncInput = useCallback(() => {
    const pressed = keysRef.current;
    let dx = 0;
    let dy = 0;
    if (pressed.has('KeyA') || pressed.has('ArrowLeft')) dx -= 1;
    if (pressed.has('KeyD') || pressed.has('ArrowRight')) dx += 1;
    if (pressed.has('KeyW') || pressed.has('ArrowUp')) dy -= 1;
    if (pressed.has('KeyS') || pressed.has('ArrowDown')) dy += 1;
    if (lastInputRef.current.dx === dx && lastInputRef.current.dy === dy) return;
    lastInputRef.current = { dx, dy };
    sendPlayerInput(dx, dy);
  }, [sendPlayerInput]);

  // Opening a modal/dialogue releases any held keys so the avatar never drifts.
  useEffect(() => {
    if (modal || dialogue) {
      keysRef.current.clear();
      if (lastInputRef.current.dx !== 0 || lastInputRef.current.dy !== 0) {
        lastInputRef.current = { dx: 0, dy: 0 };
        sendPlayerInput(0, 0);
      }
    }
  }, [modal, dialogue, sendPlayerInput]);

  // ── Player dialogue actions ────────────────────────────────────────────────
  function openDialogue(residentId: string) {
    if (!snapshot || dialogueRef.current || dialogueLock.current || modal) return;
    const resident = snapshot.residents.find((r) => r.id === residentId);
    if (!resident) return;
    if (resident.status.key === 'sleep') {
      showToast(`${resident.name}正在熟睡，还是别打扰TA了。`, 'error');
      return;
    }
    const distance = Math.hypot(snapshot.player.x - resident.x, snapshot.player.y - resident.y);
    if (distance > 2.8) {
      showToast(`离${resident.name}太远了，走近一点再聊吧。`, 'error');
      return;
    }
    dialogueLock.current = true;
    keysRef.current.clear();
    lastInputRef.current = { dx: 0, dy: 0 };
    sendPlayerInput(0, 0);
    speedBeforeDialogue.current = snapshot.speed > 0 ? snapshot.speed : lastNonZeroSpeed.current || 1;
    setDialogue({
      residentId,
      phase: 'loading',
      session: null,
      chosenChoice: null,
      outcome: null,
      transcript: [],
    });
    void (async () => {
      try {
        if (snapshot.speed !== 0) {
          try {
            await api.setSpeed(0);
            setSnapshot((prev) => (prev ? { ...prev, speed: 0 } : prev));
          } catch {
            // If pausing fails, the interaction still has a generous reach range.
          }
        }
        const result = await api.playerInteract(residentId);
        setDialogue((prev) =>
          prev && prev.residentId === residentId
            ? {
                ...prev,
                phase: 'choosing',
                session: result.session,
                transcript: result.transcript ?? [{ speaker: 'npc', text: result.session.greeting }],
              }
            : prev,
        );
        dialogueLock.current = false;
      } catch (err) {
        dialogueLock.current = false;
        setDialogue(null);
        const resume = speedBeforeDialogue.current;
        if (resume > 0) {
          try {
            const result = await api.setSpeed(resume);
            setSnapshot((prev) => (prev ? { ...prev, speed: result.speed } : prev));
          } catch {
            // The next snapshot will reconcile the speed anyway.
          }
        }
        showToast(err instanceof Error ? err.message : String(err), 'error');
      }
    })();
  }

  function handleChoose(choiceId: string) {
    const current = dialogueRef.current;
    if (!current || current.phase !== 'choosing' || !current.session) return;
    const choice = current.session.choices.find((c) => c.id === choiceId);
    if (!choice) return;
    const session = current.session;
    setDialogue({ ...current, phase: 'answering', chosenChoice: choice });
    dialogueLock.current = true;
    void (async () => {
      try {
        const result = await api.playerChoose(session.id, choiceId);
        setDialogue((prev) =>
          prev && prev.session?.id === session.id
            ? {
                ...prev,
                phase: 'answered',
                outcome: result.outcome,
                chosenChoice: choice,
                transcript:
                  result.transcript ?? [
                    ...prev.transcript,
                    { speaker: 'player', text: choice.text },
                    { speaker: 'npc', text: result.outcome.reply },
                  ],
              }
            : prev,
        );
        if (result.outcome.taskCompleted) {
          const reward = result.outcome.task?.reward ?? 0;
          showToast(`今日委托完成 · ${result.outcome.task?.title ?? ''}，获得 ${reward} 金币。`);
        }
      } catch (err) {
        setDialogue((prev) =>
          prev && prev.session?.id === session.id
            ? { ...prev, phase: 'choosing', chosenChoice: null }
            : prev,
        );
        showToast(err instanceof Error ? err.message : String(err), 'error');
      } finally {
        dialogueLock.current = false;
      }
    })();
  }

  function closeDialogue() {
    const current = dialogueRef.current;
    if (!current) return;
    if (current.phase === 'loading' || current.phase === 'answering' || current.phase === 'free_answering') return;
    const resume = speedBeforeDialogue.current;
    dialogueLock.current = false;
    setDialogue(null);
    keysRef.current.clear();
    if (lastInputRef.current.dx !== 0 || lastInputRef.current.dy !== 0) {
      lastInputRef.current = { dx: 0, dy: 0 };
      sendPlayerInput(0, 0);
    }
    if (resume > 0) {
      void api
        .setSpeed(resume)
        .then((result) => setSnapshot((prev) => (prev ? { ...prev, speed: result.speed } : prev)))
        .catch(() => undefined);
    }
  }

  function handleSay(text: string) {
    const current = dialogueRef.current;
    if (!current || current.phase !== 'answered' || !current.session) return;
    const trimmed = text.trim().slice(0, 220);
    if (!trimmed) return;
    const session = current.session;
    dialogueLock.current = true;
    setDialogue({ ...current, phase: 'free_answering' });
    void (async () => {
      try {
        const result = await api.playerSay(session.id, trimmed);
        setDialogue((prev) =>
          prev && prev.session?.id === session.id
            ? {
                ...prev,
                phase: 'answered',
                outcome: result.outcome,
                transcript: result.transcript,
              }
            : prev,
        );
        if (result.outcome.taskCompleted) {
          const reward = result.outcome.task?.reward ?? 0;
          showToast(`今日委托完成 · ${result.outcome.task?.title ?? ''}，获得 ${reward} 金币。`);
        }
      } catch (err) {
        setDialogue((prev) =>
          prev && prev.session?.id === session.id ? { ...prev, phase: 'answered' } : prev,
        );
        showToast(err instanceof Error ? err.message : String(err), 'error');
      } finally {
        dialogueLock.current = false;
      }
    })();
  }

  // ── Sleep / new day ────────────────────────────────────────────────────────
  async function handleSleepConfirm() {
    if (sleepBusy) return;
    setSleepBusy(true);
    setSleepError(null);
    try {
      const result = await api.playerSleep();
      setSnapshot(result.snapshot);
      setModal(null);
      setDialogue(null);
      dialogueLock.current = false;
      setCameraMode('player');
      const readyCount = result.snapshot.player.garden.plots.filter(
        (plot) => plot.unlocked && plot.cropId && plot.stage >= CROP_BY_ID[plot.cropId].growDays,
      ).length;
      setDayCurtain({ day: result.day, ready: readyCount });
      setPendingLetter(Boolean(result.snapshot.player.morningLetter));
      showToast(
        readyCount > 0
          ? `第 ${result.day} 天开始了。小院里有 ${readyCount} 块菜畦熟了，今日委托：${result.task.title}。`
          : `第 ${result.day} 天开始了。今日委托：${result.task.title}。`,
      );
    } catch (err) {
      setSleepError(err instanceof Error ? err.message : String(err));
    } finally {
      setSleepBusy(false);
    }
  }

  // ── Keyboard: movement, E interact, V camera, Space pause, 1/2/4/8 speeds ──
  useEffect(() => {
    if (!snapshot) return undefined;
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (MOVE_CODES.has(event.code)) {
        event.preventDefault();
        if (modal || dialogueRef.current) return;
        keysRef.current.add(event.code);
        syncInput();
        return;
      }
      if (event.code === 'KeyE') {
        if (modal || dialogueRef.current) return;
        if (nearestTalkable) {
          event.preventDefault();
          openDialogue(nearestTalkable.id);
        }
        return;
      }
      if (event.code === 'KeyV') {
        if (modal || dialogueRef.current) return;
        event.preventDefault();
        setCameraMode((mode) => (mode === 'player' ? 'town' : 'player'));
        return;
      }
      if (event.code === 'KeyG') {
        if (modal || dialogueRef.current) return;
        event.preventDefault();
        setModal('garden');
        return;
      }
      if (modal || dialogueRef.current) return;
      if (event.code === 'Escape') {
        if (rosterOpen || journalOpen) {
          event.preventDefault();
          setRosterOpen(false);
          setJournalOpen(false);
        }
        return;
      }
      if (event.code === 'Space') {
        event.preventDefault();
        void handleSpeed(snapshot.speed === 0 ? lastNonZeroSpeed.current : 0);
      } else if (['1', '2', '4', '8'].includes(event.key)) {
        void handleSpeed(Number(event.key));
      }
    };
    const up = (event: KeyboardEvent) => {
      if (keysRef.current.delete(event.code)) syncInput();
    };
    const blur = () => {
      keysRef.current.clear();
      syncInput();
    };
    window.addEventListener('keydown', handler);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', handler);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [modal, snapshot, speedBusy, nearestTalkable, handleSpeed, syncInput, rosterOpen, journalOpen]);

  const handleNewspaper = () => {
    if (dialogue) return;
    setModal('newspaper');
    if (snapshot) setLastSeenPaperCount(snapshot.newspapers.length);
  };

  async function handleInject(type: 'rain' | 'festival' | 'rumor') {
    if (!snapshot || injecting) return;
    setInjecting(type);
    try {
      const targetId = type === 'rumor' ? selectedId ?? undefined : undefined;
      await api.injectEvent(type, targetId);
      const projectName = targetId ? snapshot.residents.find((r) => r.id === targetId)?.name : undefined;
      const message =
        type === 'rain'
          ? '乌云来了，一场急雨正落向回声镇。'
          : type === 'festival'
            ? '星光节亮灯了，全镇都往星环广场去。'
            : `关于${projectName ?? '某位居民'}的流言，已经在屋檐下打转。`;
      showToast(message);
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
  const player = snapshot.player;
  const task = player.task;
  const gardenReady = player.garden.plots.filter(
    (plot) => plot.unlocked && plot.cropId && plot.stage >= CROP_BY_ID[plot.cropId].growDays,
  ).length;
  const morningLetter = player.morningLetter ?? null;
  const dialogueResident = dialogue ? snapshot.residents.find((r) => r.id === dialogue.residentId) ?? null : null;

  return (
    <div className="app-shell">
      <Header
        snapshot={snapshot}
        speedBusy={speedBusy || dialogueOpen}
        hasUnreadPaper={hasUnreadPaper}
        gardenReady={gardenReady}
        musicOn={musicOn}
        musicStarted={musicStarted}
        rosterOpen={rosterOpen}
        journalOpen={journalOpen}
        onRoster={() => setRosterOpen((open) => !open)}
        onJournal={() => setJournalOpen((open) => !open)}
        onSpeed={(speed) => void handleSpeed(speed)}
        onNewspaper={handleNewspaper}
        onGarden={() => {
          if (dialogue) return;
          setModal('garden');
        }}
        onSleep={() => {
          if (dialogue) return;
          setSleepError(null);
          setModal('sleep');
        }}
        onToggleMusic={handleToggleMusic}
        onSettings={() => {
          if (dialogue) return;
          setModal('settings');
        }}
      />

      {!connected && <div className="reconnect-banner">正在重新连接小镇广播…</div>}

      <div className="workspace">
        <aside className={`left-rail rail-drawer ${rosterOpen ? 'is-open' : ''}`} aria-hidden={!rosterOpen}>
          <div className="rail-drawer-head">
            <span>ECHO TOWN · 街坊名册</span>
            <button type="button" onClick={() => setRosterOpen(false)} aria-label="收起名册">✕</button>
          </div>
          <ResidentList residents={snapshot.residents} selectedId={selectedId} onSelect={selectResident} />
        </aside>

        <main className="stage">
          <section className="panel stage-panel">
            <div className="stage-top">
              <div className="stage-title">
                <span className="stage-beacon" />
                星环镇 · 实景
                <span className="stage-day-chip">
                  {snapshot.weather === 'rain' ? '🌧 雨' : musicFestival ? '✨ 星光节' : '☀ 晴'}
                </span>
              </div>
              <div className="stage-top-right">
                <span className="player-coin" title="你的金币">
                  🪙 {player.coins}
                </span>
                {task && (
                  <span className={`task-chip ${task.done ? 'is-done' : ''}`} title={task.description}>
                    <span className="task-icon">{task.done ? '✅' : '📌'}</span>
                    <span className="task-text">{task.done ? '今日委托已完成' : task.title}</span>
                    <b>
                      {task.progress}/{task.target}
                    </b>
                  </span>
                )}
                {morningLetter && (
                  <button
                    type="button"
                    className="letter-chip"
                    onClick={() => setModal('letter')}
                    title={`${morningLetter.senderName}的晨间来信`}
                  >
                    💌 来信
                  </button>
                )}
                <button
                  type="button"
                  className="view-switch"
                  onClick={() => setCameraMode((mode) => (mode === 'player' ? 'town' : 'player'))}
                  title="切换跟随玩家 / 全景俯瞰 (V)"
                >
                  {cameraMode === 'player' ? '🎥 跟随' : '🗺 全景'}
                </button>
              </div>
            </div>

            <TownCanvas
              map={map}
              snapshot={snapshot}
              selectedId={selectedId}
              cameraMode={cameraMode}
              onSelect={selectResident}
            />
            <div className="stage-controls-hint">
              WASD / 方向键 移动 <span>·</span> E 交谈 <span>·</span> G 小院 <span>·</span> V 视角 <span>·</span> 空格暂停
            </div>

            {nearestTalkable && !dialogue && !modal && (
              <button
                type="button"
                className="interact-prompt"
                onClick={() => openDialogue(nearestTalkable.id)}
                title={`按 E 和${nearestTalkable.name}聊聊天`}
              >
                <kbd>E</kbd>
                <span>和{nearestTalkable.name}聊聊天</span>
              </button>
            )}

            {dialogue && dialogueResident && (
              <DialogueBox
                state={dialogue}
                resident={dialogueResident}
                player={snapshot.player}
                onChoose={handleChoose}
                onSay={handleSay}
                onClose={closeDialogue}
              />
            )}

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

        <aside className={`right-rail rail-drawer ${journalOpen ? 'is-open' : ''}`} aria-hidden={!journalOpen}>
          <div className="rail-drawer-head">
            <span>ECHO TOWN · 街坊与回声</span>
            <button type="button" onClick={() => setJournalOpen(false)} aria-label="收起街坊与回声">✕</button>
          </div>
          <ResidentDetail resident={selectedResident} residents={snapshot.residents} venues={map.venues} />
          <EventFeed snapshot={snapshot} onSelect={selectResident} />
        </aside>
      </div>

      {modal === 'newspaper' && (
        <NewspaperModal newspapers={snapshot.newspapers} now={snapshot.now} onClose={() => setModal(null)} />
      )}
      {modal === 'settings' && <SettingsModal snapshot={snapshot} onClose={() => setModal(null)} />}
      {modal === 'letter' && morningLetter && (
        <MorningLetterModal snapshot={snapshot} onClose={() => setModal(null)} />
      )}
      {modal === 'garden' && (
        <GardenModal
          snapshot={snapshot}
          onClose={() => setModal(null)}
          onSnapshot={setSnapshot}
          onToast={showToast}
        />
      )}
      {modal === 'sleep' && (
        <SleepModal
          snapshot={snapshot}
          busy={sleepBusy}
          error={sleepError}
          onClose={() => setModal(null)}
          onConfirm={() => void handleSleepConfirm()}
        />
      )}

      {toast && (
        <div key={toast.id} className={`toast ${toast.kind === 'error' ? 'toast-error' : ''}`} role="status">
          {toast.text}
        </div>
      )}
      {dayCurtain && (
        <div className="day-curtain" key={dayCurtain.day} aria-live="polite">
          <div className="day-curtain-inner">
            <span className="day-curtain-kicker">A NEW DAY IN ECHO TOWN</span>
            <h2>第 {dayCurtain.day} 天</h2>
            <p>
              {dayCurtain.ready > 0
                ? `小院里有 ${dayCurtain.ready} 块菜畦熟了。晨露还在叶子上，今天也慢慢过吧。`
                : '窗外的面包香叫醒了小镇。今天也慢慢过吧。'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
