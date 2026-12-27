import { useEffect, useState, type FormEvent } from 'react';
import type {
  DialogueMessage,
  PlayerChoiceOutcome,
  PlayerDialogueChoice,
  PlayerDialogueSession,
  PlayerState,
  Resident,
} from '../../shared/types';
import { moodInfo } from '../utils';
import { Portrait, type PortraitExpression } from './Portrait';

export type DialoguePhase = 'loading' | 'choosing' | 'answering' | 'answered' | 'free_answering';

export interface DialogueViewState {
  residentId: string;
  phase: DialoguePhase;
  session: PlayerDialogueSession | null;
  chosenChoice: PlayerDialogueChoice | null;
  outcome: PlayerChoiceOutcome | null;
  transcript: DialogueMessage[];
}

interface Props {
  state: DialogueViewState;
  resident: Resident;
  player: PlayerState;
  onChoose: (choiceId: string) => void;
  onSay: (text: string) => void;
  onClose: () => void;
}

export function DialogueBox({ state, resident, player, onChoose, onSay, onClose }: Props) {
  const { phase, session, chosenChoice, outcome } = state;
  const [draft, setDraft] = useState('');
  const busy = phase === 'loading' || phase === 'answering' || phase === 'free_answering';
  const relationship = player.relationships[resident.id];
  const mood = moodInfo(resident.mood);
  const transcript =
    state.transcript.length > 0
      ? state.transcript
      : session && chosenChoice && outcome
        ? [
            { speaker: 'npc' as const, text: session.greeting },
            { speaker: 'player' as const, text: chosenChoice.text },
            { speaker: 'npc' as const, text: outcome.reply },
          ]
        : [];

  let portraitExpression: PortraitExpression = resident.mood >= 66 ? 'happy' : resident.mood < 32 ? 'sad' : 'neutral';
  if (phase === 'loading' || phase === 'answering' || phase === 'free_answering') portraitExpression = 'thinking';
  if (phase === 'answered' && outcome) {
    portraitExpression =
      outcome.affinityDelta < 0 ? 'annoyed' : outcome.affinityDelta > 0 ? 'happy' : 'neutral';
  }

  useEffect(() => {
    setDraft('');
  }, [phase, resident.id]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (busy) return;
      if (event.code === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (phase === 'choosing' && session) {
        const index = ['Digit1', 'Digit2', 'Digit3'].indexOf(event.code);
        if (index >= 0 && session.choices[index]) {
          event.preventDefault();
          event.stopPropagation();
          onChoose(session.choices[index]!.id);
        }
      }
      if (phase === 'answered' && (event.code === 'Space' || event.code === 'Enter')) {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [busy, phase, session, onChoose, onClose]);

  const earned = outcome?.taskCompleted && outcome.task ? outcome.task.reward : 0;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setDraft('');
    onSay(text);
  }

  return (
    <section
      className={`dialogue-box phase-${phase}`}
      data-phase={phase}
      role="dialog"
      aria-label={`和${resident.name}对话`}
    >
      <div className="dialogue-portrait-wrap">
        <Portrait figure={{ ...resident }} className="portrait-dialogue" expression={portraitExpression} />
        <div className="dialogue-portrait-role">{resident.icon} {resident.role}</div>
      </div>

      <div className="dialogue-body">
        <div className="dialogue-head">
          <div className="dialogue-who">
            <span className="dialogue-name">{resident.name}</span>
            <span className="dialogue-alias">{resident.alias}</span>
            <span className="dialogue-mood">{mood.emoji} {mood.label}</span>
          </div>
          <div className="dialogue-head-right">
            {relationship && (
              <span className="dialogue-relation" title="你与这位居民的关系">
                {relationshipInfoText(relationship.affinity)} · {Math.round(relationship.affinity)}
              </span>
            )}
            {session?.source === 'llm' && <span className="dialogue-llm-tag">✦ AI 即兴</span>}
            <button
              type="button"
              className="dialogue-close"
              onClick={onClose}
              disabled={busy}
              aria-label="结束对话"
              title={busy ? '等TA说完这一句' : '结束对话 (Esc)'}
            >
              ✕
            </button>
          </div>
        </div>

        {phase === 'loading' && (
          <div className="dialogue-loading" aria-live="polite">
            <span>{resident.name}抬起头，正在想该说什么</span>
            <i />
            <i />
            <i />
          </div>
        )}

        {phase !== 'loading' && session && (
          <>
            {phase === 'choosing' && (
              <>
                <p className="dialogue-greeting">“{session.greeting}”</p>
                <div className="dialogue-choices" role="group" aria-label="选择你想说的话">
                  {session.choices.map((choice, index) => (
                    <button
                      type="button"
                      key={choice.id}
                      className="dialogue-choice"
                      onClick={() => onChoose(choice.id)}
                    >
                      <span className="choice-key">{index + 1}</span>
                      <span>{choice.text}</span>
                    </button>
                  ))}
                </div>
                <div className="dialogue-free-hint">选一句回应就能继续聊；聊完之后，还可以用自己的话接着说。</div>
              </>
            )}

            {phase === 'answering' && chosenChoice && (
              <div className="dialogue-history" aria-live="polite">
                <p className="dialogue-player-line">
                  <span>你</span>“{chosenChoice.text}”
                </p>
                <div className="dialogue-typing">
                  {resident.name}正在回答<i />
                  <i />
                  <i />
                </div>
              </div>
            )}

            {(phase === 'answered' || phase === 'free_answering') && (
              <>
                <div className="dialogue-chat-log" aria-live="polite">
                  {transcript.map((message, index) => (
                    <p
                      key={`${index}-${message.speaker}`}
                      className={`dialogue-chat-line ${message.speaker === 'player' ? 'dialogue-player-line' : 'dialogue-npc-line'}`}
                    >
                      <span>{message.speaker === 'player' ? '你' : resident.name}</span>“{message.text}”
                    </p>
                  ))}
                </div>

                {phase === 'free_answering' && (
                  <div className="dialogue-typing">
                    {resident.name}正在想怎么接你的话<i />
                    <i />
                    <i />
                  </div>
                )}

                {phase === 'answered' && outcome && (
                  <>
                    <div className="dialogue-footer">
                      <div className="dialogue-effects">
                        <span className="effect-chip is-warm">好感 {outcome.affinityDelta >= 0 ? '+' : ''}{outcome.affinityDelta}</span>
                        <span className="effect-chip is-mint">熟识 +{outcome.familiarityDelta}</span>
                        {earned > 0 && <span className="effect-chip is-gold">今日委托完成 · +{earned} 金币</span>}
                      </div>
                      <button type="button" className="dialogue-done" onClick={onClose}>
                        收进今天
                        <span>Esc</span>
                      </button>
                    </div>
                    <form className="dialogue-say-form" onSubmit={handleSubmit}>
                      <span className="dialogue-say-icon" aria-hidden="true">✎</span>
                      <input
                        className="dialogue-say-input"
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        placeholder={`或者，用自己的话接着对${resident.name}说点什么…`}
                        aria-label={`对${resident.name}说点什么`}
                        maxLength={200}
                        autoComplete="off"
                      />
                      <button type="submit" className="dialogue-say-submit" disabled={draft.trim().length === 0}>
                        说
                      </button>
                    </form>
                    <div className="dialogue-say-hint">
                      ✦ {resident.name}会接着你的话往下聊，也会把你说的记进心里。
                    </div>
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function relationshipInfoText(affinity: number): string {
  if (affinity >= 62) return '挚友';
  if (affinity >= 36) return '朋友';
  if (affinity >= 18) return '熟人';
  if (affinity <= -40) return '冤家';
  if (affinity <= -10) return '有点不对付';
  return '刚认识';
}
