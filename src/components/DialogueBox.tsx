import { useEffect } from 'react';
import type {
  PlayerChoiceOutcome,
  PlayerDialogueChoice,
  PlayerDialogueSession,
  PlayerState,
  Resident,
} from '../../shared/types';
import { moodInfo } from '../utils';
import { Portrait, type PortraitExpression } from './Portrait';

export type DialoguePhase = 'loading' | 'choosing' | 'answering' | 'answered';

export interface DialogueViewState {
  residentId: string;
  phase: DialoguePhase;
  session: PlayerDialogueSession | null;
  chosenChoice: PlayerDialogueChoice | null;
  outcome: PlayerChoiceOutcome | null;
}

interface Props {
  state: DialogueViewState;
  resident: Resident;
  player: PlayerState;
  onChoose: (choiceId: string) => void;
  onClose: () => void;
}

export function DialogueBox({ state, resident, player, onChoose, onClose }: Props) {
  const { phase, session, chosenChoice, outcome } = state;
  const busy = phase === 'loading' || phase === 'answering';
  const relationship = player.relationships[resident.id];
  const mood = moodInfo(resident.mood);
  let portraitExpression: PortraitExpression = resident.mood >= 66 ? 'happy' : resident.mood < 32 ? 'sad' : 'neutral';
  if (phase === 'loading' || phase === 'answering') portraitExpression = 'thinking';
  if (phase === 'answered' && outcome) {
    portraitExpression =
      outcome.affinityDelta < 0 ? 'annoyed' : outcome.affinityDelta > 0 ? 'happy' : 'neutral';
  }

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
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
            {session?.source === 'llm' && <span className="dialogue-llm-tag">✦ LLM 即兴</span>}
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
            <p className="dialogue-greeting">“{session.greeting}”</p>

            {phase === 'choosing' && (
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

            {phase === 'answered' && chosenChoice && outcome && (
              <>
                <div className="dialogue-history">
                  <p className="dialogue-player-line">
                    <span>你</span>“{chosenChoice.text}”
                  </p>
                  <p className="dialogue-npc-line">
                    <span>{resident.name}</span>“{outcome.reply}”
                  </p>
                </div>
                <div className="dialogue-footer">
                  <div className="dialogue-effects">
                    <span className="effect-chip is-warm">好感 +{outcome.affinityDelta}</span>
                    <span className="effect-chip is-mint">熟识 +{outcome.familiarityDelta}</span>
                    {earned > 0 && <span className="effect-chip is-gold">今日委托完成 · +{earned} 金币</span>}
                  </div>
                  <button type="button" className="dialogue-done" onClick={onClose}>
                    收下这句话
                    <span>Enter</span>
                  </button>
                </div>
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
