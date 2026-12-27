import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { LlmStatus, Newspaper, Snapshot } from '../../shared/types';
import { api } from '../api';
import { dayOf } from '../utils';
import { CROP_BY_ID } from '../../shared/farming';
import { Portrait } from './Portrait';

export function ModalShell({
  children,
  onClose,
  className = '',
}: {
  children: ReactNode;
  onClose: () => void;
  className?: string;
}) {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={`modal ${className}`} role="dialog" aria-modal="true">
        <button type="button" className="modal-close" onClick={onClose} aria-label="关闭" title="关闭 (Esc)">
          ✕
        </button>
        {children}
      </div>
    </div>
  );
}

export function NewspaperModal({
  newspapers,
  now,
  onClose,
}: {
  newspapers: Newspaper[];
  now: number;
  onClose: () => void;
}) {
  const [pickedId, setPickedId] = useState<string | null>(null);
  const paper = newspapers.find((p) => p.id === pickedId) ?? newspapers.at(-1);

  return (
    <ModalShell onClose={onClose} className="paper-modal">
      <div className="modal-kicker">THE ECHO TOWN DAILY · 档案室</div>
      {!paper ? (
        <div className="paper paper-placeholder">
          <div className="paper-masthead">回声镇日报</div>
          <div className="paper-ornament">✦ ✦ ✦</div>
          <h2>第一份日报正在排版中</h2>
          <p>
            现在是第 {dayOf(now)} 天。今晚 24:00，当天的闲话、流言、天气和面包香气会被一并印进油墨里。
          </p>
          <p className="paper-small">按空格暂停，或点击上方「32×」让时间快一点。</p>
        </div>
      ) : (
        <>
          <article className="paper">
            <div className="paper-topline">
              <span>ECHO TOWN DAILY</span>
              <span>定价：一个早安</span>
              <span>{paper.edition}</span>
            </div>
            <div className="paper-rule thick" />
            <div className="paper-masthead">回声镇日报</div>
            <div className="paper-subtitle">“把寻常的一天过好，就是小镇最大的新闻”</div>
            <div className="paper-rule" />
            <h1 className="paper-headline">{paper.headline}</h1>
            <div className="paper-byline">本报编辑部 · 回声镇星环广场电</div>
            <p className="paper-summary">{paper.summary}</p>
            <div className="paper-lower">
              <div className="paper-highlights">
                <h3>今日看点</h3>
                <ul>
                  {paper.highlights.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
              <blockquote className="paper-quote">
                <span className="quote-glyph">“</span>
                {paper.quote.text}
                <cite>—— {paper.quote.author}</cite>
              </blockquote>
            </div>
            <div className="paper-rule" />
            <div className="paper-footer">
              <span>本版由回声镇自动排版机生成</span>
              <span>{paper.source === 'llm' ? '主编：本地 LLM' : '主编：模板叙事引擎'}</span>
            </div>
          </article>
          {newspapers.length > 1 && (
            <div className="paper-archive">
              <span>往期</span>
              {[...newspapers].reverse().map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={p.id === paper.id ? 'is-active' : ''}
                  onClick={() => setPickedId(p.id)}
                >
                  第 {p.day} 天
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </ModalShell>
  );
}

const LM_STUDIO_URL = 'http://127.0.0.1:1234/v1';
const OLLAMA_URL = 'http://127.0.0.1:11434/v1';

const LLM_STATE_COPY: Record<LlmStatus['state'], { title: string; icon: string }> = {
  disabled: { title: '模板叙事模式', icon: '✎' },
  checking: { title: '正在探测本地服务…', icon: '◌' },
  ready: { title: '本地 LLM 已接通', icon: '✦' },
  error: { title: '碰了碰门，没人应', icon: '!' },
};

export function SettingsModal({ snapshot, onClose }: { snapshot: Snapshot; onClose: () => void }) {
  const [baseUrl, setBaseUrl] = useState(snapshot.llm.baseUrl);
  const [model, setModel] = useState(snapshot.llm.model);
  const [apiKey, setApiKey] = useState('');
  const [status, setStatus] = useState<LlmStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const liveStatus = status ?? snapshot.llm;
  const stateCopy = LLM_STATE_COPY[liveStatus.state];

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api.configureLlm({ baseUrl: baseUrl.trim(), model: model.trim(), apiKey: apiKey.trim() || undefined });
      setStatus(result.status);
      if (result.status.ready) setApiKey('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleProbe() {
    setBusy(true);
    setError(null);
    try {
      const result = await api.probeLlm();
      setStatus(result.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    setBusy(true);
    setError(null);
    try {
      await api.resetWorld();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  function usePreset(url: string) {
    setBaseUrl(url);
    setError(null);
  }

  return (
    <ModalShell onClose={onClose} className="settings-modal">
      <div className="modal-kicker">TOWN SETTINGS · 控制室</div>
      <h2 className="modal-title">小镇设置</h2>

      <section className="settings-section">
        <div className="settings-heading-row">
          <div>
            <h3>本地 LLM 叙事引擎</h3>
            <p className="settings-help">
              可选。接入本机的 OpenAI 兼容服务，让居民的对话更长出一点性格。小镇不会等待模型：连不上时自动使用内置模板，剧情照常继续。
            </p>
          </div>
          <div className={`llm-state-pill state-${liveStatus.state}`}>
            <span>{stateCopy.icon}</span>
            {stateCopy.title}
          </div>
        </div>

        <div className={`settings-status state-${liveStatus.state}`}>
          <span className="status-orb" />
          <div>
            {liveStatus.state === 'disabled' && <p>目前由模板叙事引擎负责所有对话。配置 Base URL 后即可启用 LLM 润色。</p>}
            {liveStatus.state === 'checking' && <p>正在向本地服务问好，请稍等片刻…</p>}
            {liveStatus.state === 'ready' && (
              <p>
                已连接 <strong>{liveStatus.model || '本地模型'}</strong> · 已完成 <strong>{liveStatus.completed}</strong> 段润色
                {liveStatus.failed > 0 ? ` · 失败 ${liveStatus.failed}` : ''}
                {liveStatus.queued + liveStatus.active > 0 ? ` · 排队 ${liveStatus.queued + liveStatus.active}` : ''}
                {liveStatus.lastLatencyMs != null ? ` · 最近 ${liveStatus.lastLatencyMs}ms` : ''}
              </p>
            )}
            {liveStatus.state === 'error' && <p>原因：{liveStatus.lastError ?? '无法连接到本地服务'}</p>}
            {(liveStatus.state === 'ready' || liveStatus.state === 'disabled') && liveStatus.lastError && (
              <p className="status-subline">最近一条任务提示：{liveStatus.lastError}</p>
            )}
          </div>
        </div>

        <form onSubmit={handleSave} className="llm-form">
          <div className="preset-row">
            <button type="button" className="preset-btn" onClick={() => usePreset(LM_STUDIO_URL)}>
              LM Studio 默认地址
            </button>
            <button type="button" className="preset-btn" onClick={() => usePreset(OLLAMA_URL)}>
              Ollama 默认地址
            </button>
            <span className="preset-hint">服务需已启动，并加载一个指令型模型</span>
          </div>
          <label className="field">
            <span>Base URL</span>
            <input
              type="text"
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
              placeholder={LM_STUDIO_URL}
              spellCheck={false}
              autoComplete="off"
            />
          </label>
          <div className="field-row">
            <label className="field grow">
              <span>模型 ID</span>
              <input
                type="text"
                value={model}
                onChange={(event) => setModel(event.target.value)}
                placeholder="例如 qwen3-4b-instruct-2507"
                spellCheck={false}
                autoComplete="off"
              />
            </label>
            <label className="field key-field">
              <span>API Key（可选）</span>
              <input
                type="password"
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                placeholder="本地服务通常留空"
                autoComplete="off"
              />
            </label>
          </div>
          <p className="field-tip">
            点「保存并探测」会读取 <code>/models</code>；模型 ID 留空时会自动选择服务返回的第一个模型。推理只在本机进行。
          </p>
          <div className="form-actions">
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy ? '探测中…' : '保存并探测'}
            </button>
            {liveStatus.configured && (
              <button type="button" className="btn-secondary" onClick={handleProbe} disabled={busy}>
                重新探测
              </button>
            )}
            <button
              type="button"
              className="btn-text"
              disabled={busy}
              onClick={() => {
                setBaseUrl('');
                setModel('');
                setApiKey('');
                void api.configureLlm({ baseUrl: '', model: '', apiKey: undefined }).then((result) => setStatus(result.status));
              }}
            >
              断开并仅用模板
            </button>
          </div>
        </form>
        {error && <p className="form-error">{error}</p>}
      </section>

      <section className="settings-section settings-about">
        <h3>关于这座小镇</h3>
        <div className="about-grid">
          <div>
            <span>居民</span>
            <strong>{snapshot.stats.population} 位</strong>
          </div>
          <div>
            <span>今日总对话</span>
            <strong>{snapshot.stats.conversations} 次</strong>
          </div>
          <div>
            <span>记忆条目</span>
            <strong>{snapshot.stats.memoryCount}</strong>
          </div>
          <div>
            <span>运行时长</span>
            <strong>{Math.floor(snapshot.stats.uptimeSeconds / 60)} 分钟</strong>
          </div>
        </div>
        <p className="settings-help">
          所有事件会以 JSONL 追加写入 <code>data/events.jsonl</code>，方便之后做回放、关系图或数据挖掘。重启服务会开启新的一天，但不会删除旧日志。
        </p>
        <div className="danger-row">
          <a className="btn-secondary as-link" href="/api/export/events" download>
            下载事件日志
          </a>
          {confirmReset ? (
            <button type="button" className="btn-danger" onClick={handleReset} disabled={busy}>
              再点一次确认重置
            </button>
          ) : (
            <button type="button" className="btn-text danger-text" onClick={() => setConfirmReset(true)}>
              重新开始小镇…
            </button>
          )}
        </div>
      </section>
    </ModalShell>
  );
}

export function SleepModal({
  snapshot,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  snapshot: Snapshot;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const p = snapshot.player;
  const task = p.task;
  const day = dayOf(snapshot.now);
  const planted = p.garden.plots.filter((plot) => plot.unlocked && plot.cropId);
  const watered = planted.filter((plot) => plot.watered);
  const willBeReady = planted.filter((plot) => {
    const crop = CROP_BY_ID[plot.cropId!];
    if (plot.stage >= crop.growDays) return false;
    return (plot.watered || snapshot.weather === 'rain') && plot.stage + 1 >= crop.growDays;
  }).length;
  const gardenNote =
    planted.length === 0
      ? '小院还空着。明早可以撒下第一把种子。'
      : snapshot.weather === 'rain'
        ? `今晚有雨，${planted.length} 块菜畦会自己喝饱水${willBeReady > 0 ? `，明早会有 ${willBeReady} 块成熟` : ''}。`
        : willBeReady > 0
          ? `小院有 ${willBeReady} 块菜畦会在明早成熟，露水正等着它们。`
          : `小院有 ${planted.length} 块菜畦，其中 ${watered.length} 块已浇水。记得回来看看它们。`;
  return (
    <ModalShell onClose={onClose} className="sleep-modal">
      <div className="sleep-moon">☾</div>
      <div className="modal-kicker">GOOD NIGHT · 日报社的阁楼</div>
      <h2 className="modal-title">把今天收进日记里？</h2>
      <p className="sleep-copy">
        第 {day} 天的回声镇会自己走完剩下的夜晚，你会在明早七点被窗外的面包香叫醒。
        休息前没做完的委托会换成一张新的。
      </p>
      <div className="sleep-summary">
        <div>
          <span>今天聊过的居民</span>
          <strong>{p.talkedToday.length} 位</strong>
        </div>
        <div>
          <span>今日委托</span>
          <strong>{task ? (task.done ? '已完成' : `${task.progress}/${task.target}`) : '—'}</strong>
        </div>
        <div>
          <span>金币</span>
          <strong>{p.coins}</strong>
        </div>
      </div>
      {task && !task.done && <p className="sleep-warning">「{task.title}」还差一点——不过明天会是新的一天。</p>}
      <p className="sleep-garden-note">🌱 {gardenNote}</p>
      {error && <p className="form-error">{error}</p>}
      <div className="sleep-actions">
        <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
          再逛一会儿
        </button>
        <button type="button" className="btn-primary sleep-confirm" onClick={onConfirm} disabled={busy}>
          {busy ? '正在熄灯…' : '☾ 休息到明早'}
        </button>
      </div>
    </ModalShell>
  );
}

export function MorningLetterModal({ snapshot, onClose }: { snapshot: Snapshot; onClose: () => void }) {
  const letter = snapshot.player.morningLetter;
  if (!letter) return null;
  const sender = snapshot.residents.find((resident) => resident.id === letter.senderId);
  const order = snapshot.player.garden.order;
  const orderCrop = order ? CROP_BY_ID[order.cropId] : null;
  return (
    <ModalShell onClose={onClose} className="letter-modal">
      <div className="letter-paper">
        <div className="letter-topline">
          <span>ECHO TOWN · MORNING POST</span>
          <span>第 {letter.day} 天 · 清晨</span>
        </div>
        <div className="letter-rule" />
        <div className="letter-head">
          {sender && <Portrait figure={{ ...sender }} className="portrait-letter" expression="happy" />}
          <div>
            <div className="letter-kicker">枕边多了一张小纸条</div>
            <h2 className="letter-title">给{snapshot.player.name}的晨间来信</h2>
            <div className="letter-from">
              {letter.senderName}
              {sender ? ` · ${sender.role}` : ''}
            </div>
          </div>
        </div>
        <div className="letter-body-wrap">
          <span className="letter-quote-mark">“</span>
          <p className="letter-body">{letter.text}</p>
        </div>
        <div className="letter-sign-row">
          {letter.source === 'llm' && <span className="letter-ai-tag">✦ 由本地 AI 即兴写下</span>}
          <span className="letter-signature">—— {letter.senderName}</span>
        </div>
        <div className="letter-footer">
          {order && orderCrop && !order.fulfilled ? (
            <span>
              今天的小院订单：<b>{order.residentName}</b> 想换 {order.quantity} 份{orderCrop.name}
            </span>
          ) : (
            <span>今天也慢慢过吧。小院和镇上的灯都会等你。</span>
          )}
          <button type="button" className="letter-close-btn" onClick={onClose}>
            收进日记
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
