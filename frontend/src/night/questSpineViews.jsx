// questSpineViews.jsx — the quest spine on screen (night/questSpineRun.js moves it): the dialogue card a Talk to a giver
// shows, and the objective line the quest tracker leads with. Both mount through the boot chunk's slots (HUD.jsx,
// QuestSystem.jsx QuestTracker) once the night chunk installs.
import React, { useEffect } from 'react';
import { useGameStore } from '../store/useGameStore';
import { useT } from '../i18n/i18n.js';
import { Panel } from '../ui/primitives/index.js';
import { useHudMode, cardPlace } from '../ui/hudLayout.js';
import { BEATS, currentBeat } from './questSpine.js';

/** How long the dialogue card stays up, ms: a giver's two lines read in that, and a Talk again inside it takes the beat. */
export const CARD_MS = 12000;

/** The card's last line by what the Talk did: the way to take an offer, what was taken on, what the hand-in paid. */
const FOOT = { offer: 'spine.takeHint', taken: 'spine.taken', wait: 'spine.waitHint', done: 'spine.paid' };

/** The dialogue card: the giver's name and their line for the beat, then what to do next. Non-modal: the game keeps its
 *  input, and a second Talk is the answer. */
function SpineCard() {
  const t = useT();
  const mode = useHudMode();
  const shown = useGameStore((s) => s.spineCard);
  useEffect(() => {
    if (!shown) return undefined;
    const id = setTimeout(() => {
      if (useGameStore.getState().spineCard === shown) useGameStore.setState({ spineCard: null });
    }, CARD_MS);
    return () => clearTimeout(id);
  }, [shown]);
  const beat = shown ? BEATS[shown.index] : null;
  if (!beat) return null;
  const line = shown.mode === 'done' ? 'done' : shown.mode === 'wait' ? 'wait' : 'offer';
  return (
    <div data-testid="spine-card" data-spine-beat={beat.id} data-spine-mode={shown.mode}
      className="pointer-events-none absolute left-1/2 -translate-x-1/2 z-30" style={{ width: 380, ...cardPlace(mode) }}>
      <Panel variant="raise" className={mode.touch ? 'px-3 py-2' : 'px-4 py-3'}>
        <div className="font-display uppercase tracking-wide text-accent text-sm">{t(`spine.who.${beat.giver}`)}</div>
        <div className="mt-1 text-text text-sm leading-snug">{t(`spine.${beat.id}.${line}`)}</div>
        <div className="mt-2 text-text-muted text-xs font-bold">
          {t(FOOT[shown.mode], { title: t(`spine.${beat.id}.title`), xp: beat.xp, coins: beat.coins })}
        </div>
      </Panel>
    </div>
  );
}

/** What the story asks of the player now, in words, for the quest tracker and the Journal: the beat's title, who gives
 *  it, what they said when it was taken on, and the next step (who to see, to take it or to hand it in, or the beat's
 *  ask); null once the story is told. */
function spineTask(t, spine) {
  const beat = currentBeat(spine);
  if (!beat) return null;
  const giver = t(`spine.who.${beat.giver}`);
  const next = !spine.accepted ? t('spine.seeGiver', { who: giver }) : spine.done ? t('spine.returnTo', { who: giver }) : t(`spine.${beat.id}.ask`);
  return { id: beat.id, title: t(`spine.${beat.id}.title`), giver, said: spine.accepted ? t(`spine.${beat.id}.offer`) : null, next };
}

/** The story's one line for the quest tracker. */
function SpineObjective() {
  const t = useT();
  const task = spineTask(t, useGameStore((s) => s.questSpine));
  if (!task) return null;
  return (
    <span data-testid="spine-objective" data-spine-beat={task.id} className="min-w-0 text-xs leading-snug">
      <span className="font-bold text-text">{task.title}</span>
      <span className="text-text-muted">{' \u00B7 '}{task.next}</span>
    </span>
  );
}

/** What the boot chunk mounts and asks of the story once the night chunk is in (the store's spineViews). */
export const SPINE_VIEWS = { Card: SpineCard, Objective: SpineObjective, task: spineTask, open: (spine) => !!currentBeat(spine) };
