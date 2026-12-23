// questSpineViews.jsx — the quest spine on screen (night/questSpineRun.js moves it): the dialogue card a Talk to a giver
// shows, the objective line under the compass, and where the story sends the player (ui/following.js). They mount through the
// boot chunk's slots (HUD.jsx, ui/hud/Way.jsx) once the night chunk installs.
import React, { useEffect } from 'react';
import { useGameStore } from '../store/useGameStore';
import { useT } from '../i18n/i18n.js';
import { treasureTaken } from '../missions/story.ts';
import { BEATS, currentBeat } from './questSpine.js';

/** How long the dialogue card stays up, ms: a giver's two lines read in that, and a Talk again inside it takes the beat. */
export const CARD_MS = 12000;

/** The card's last line by what the Talk did: the way to take an offer, what was taken on, what the hand-in paid. */
const FOOT = { offer: 'spine.takeHint', taken: 'spine.taken', wait: 'spine.waitHint', done: 'spine.paid' };

/** The dialogue card: the giver's name and their line for the beat, then what to do next. Non-modal: the game keeps its
 *  input, and a second Talk is the answer. */
export function SpineCard() {
  const t = useT();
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
  // The dragon's hand-in points on to the treasure, while that is still to take (missions/story.ts).
  const on = shown.mode === 'done' && beat.id === 'dragon' && !treasureTaken(useGameStore.getState().missions);
  const line = shown.mode === 'done' ? 'done' : shown.mode === 'wait' ? 'wait' : 'offer';
  return (
    <div data-testid="spine-card" data-spine-beat={beat.id} data-spine-mode={shown.mode} className="says halo">
      <div className="says-who">{t(`spine.who.${beat.giver}`)}</div>
      <div className="says-line">{t(on ? 'spine.dragon.doneOn' : `spine.${beat.id}.${line}`)}</div>
      <div className="says-next">{t(FOOT[shown.mode], { title: t(`spine.${beat.id}.title`), xp: beat.xp, coins: beat.coins })}</div>
    </div>
  );
}

/** The story's one line under the compass: what to do now, or who to see (to take the next beat, or to hand this one in),
 *  or nothing once the story is told. */
export function SpineObjective() {
  const t = useT();
  const spine = useGameStore((s) => s.questSpine);
  const beat = currentBeat(spine);
  if (!beat) return null;
  const who = t(`spine.who.${beat.giver}`);
  return (
    <span data-testid="spine-objective" data-spine-beat={beat.id}>
      {!spine.accepted ? t('spine.seeGiver', { who }) : spine.done ? t('spine.returnTo', { who }) : t(`spine.${beat.id}.ask`)}
    </span>
  );
}

const PLACE = { forge: { villager: 'smith' }, shrine: { shrine: true }, dragon: { dragon: true } };

/** Where the story sends the player now (ui/following.js), or null for a beat done anywhere. */
export function spineTarget(spine) {
  const beat = currentBeat(spine);
  if (!beat) return null;
  return !spine.accepted || spine.done ? { villager: beat.giver } : PLACE[beat.id] ?? null;
}
