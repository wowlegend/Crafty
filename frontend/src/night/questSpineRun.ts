// questSpineRun.js — the quest spine in the running game (night/questSpine.js holds its rules). Installed by
// night/night.js: it keeps the store's questSpine safe, moves it on the game's own events, and answers a Talk to a
// villager (input/talk.js, through the store's spineTalk) with the beat's line on the dialogue card.
import type { StoreApi } from 'zustand';
import type { GameState, QuestSpine } from '../store/gameState.ts';
import type { EVENTS, on as listen } from '../game/eventBus.ts';
import {
  currentBeat, sanitizeSpine, talkAction, accept, handIn, onEvent, isGateKill, type BeatEvent, type SpineWorld,
} from './questSpine.ts';
import { leadsWorld } from '../net/role.ts';

/** How long after an offer a second Talk to the same giver takes the beat on, ms on the page clock. Long enough to read
 *  the line, short enough that a Talk minutes later reads the offer again instead of taking it unseen. */
export const OFFER_TAKE_MS = 15000;

export interface SpineDeps extends Pick<StoreApi<GameState>, 'getState' | 'setState'> {
  /** The event bus's own. */
  on: typeof listen;
  events: typeof EVENTS;
  /** The page clock, ms. */
  now: () => number;
}

export function makeQuestSpine({ getState, setState, on, events, now }: SpineDeps) {
  const spine = () => getState().questSpine;
  const write = (next: QuestSpine) => { if (next !== spine()) setState({ questSpine: next }); };
  // What a beat may stand on. In a friend's world the shrines lit and the dragon slain before this player came are not their
  // story: only what changed since they arrived meets it.
  let before: { lit: readonly string[]; slain: boolean } = { lit: [], slain: false };
  const world = (): SpineWorld => {
    const { questState, litShrines, bossDefeated, hearthLit, hearthFlame } = getState();
    return { hearthLit, hearthFlame, questState, litShrines: litShrines.filter((k) => !before.lit.includes(k)), bossDefeated: bossDefeated && !before.slain };
  };
  const card = (mode: 'offer' | 'taken' | 'done' | 'wait', index: number, who: string) => setState({ spineCard: { mode, index, who, at: now() } });

  /** The saved record made safe, from the loaded quest log's claims for a save that predates the spine. */
  const settle = () => {
    const s = getState();
    before = leadsWorld() ? { lit: [], slain: false } : { lit: s.litShrines, slain: s.bossDefeated };
    write(sanitizeSpine(s.questSpine, s.questState?.completedQuestIds));
  };

  /** An event that may meet the taken beat; says so once when it does. */
  const meet = (event: BeatEvent | 'world') => {
    const was = spine();
    if (!was || !was.accepted || was.done) return;
    const next = onEvent(was, event, world());
    if (next === was) return;
    write(next);
    getState().addNotification?.('spine.met', 'quest', { vars: { who: { key: `spine.who.${currentBeat(next)!.giver}` } } });
  };

  /** A Talk to the villager of `role` named `who`: 'took' when the story answered it (an offer, a take, a hand-in), 'wait'
   *  when the beat is theirs and still open (the card reminds; the villager's own action follows), else null. */
  const talk = (role: string | undefined, who: string): 'took' | 'wait' | null => {
    let s = spine();
    if (!s) return null;
    let action = talkAction(s, role);
    const beat = currentBeat(s);
    if (!action || !beat) return null;
    // Already done when it is asked for: it is thanked for, not asked.
    if (action === 'offer' && beat.standing?.(world())) { s = accept(s, world()); action = 'handIn'; }
    const shown = getState().spineCard;
    if (action === 'offer') {
      const seen = shown && shown.mode === 'offer' && shown.index === s.index && now() - shown.at < OFFER_TAKE_MS;
      if (!seen) { card('offer', s.index, who); return 'took'; }
      write(accept(s, world()));
      card('taken', s.index, who);
      return 'took';
    }
    if (action === 'handIn') {
      write(handIn(s));
      card('done', s.index, who); // before it pays: what a level brings is told after these words where there is no room beside them
      const st = getState();
      if (beat.xp) st.grantXP?.(beat.xp, 'Quest');
      if (beat.coins) st.addCoins?.(beat.coins);
      return 'took';
    }
    card('wait', s.index, who);
    return 'wait';
  };

  const offs = [
    on(events.mobKill, (mobType, _at, source) => { if (isGateKill(mobType, source)) meet('kill'); }),
    on(events.forgeBought, () => meet('buy')),
    on(events.dawn, () => meet('dawn')),
    on(events.siegeBroken, () => meet('captain')),
  ];
  let loadedAt = getState().worldLoadedAt;

  /** A store change: a load re-settles the record; a lit shrine or a slain dragon may meet a beat that stands on them. */
  const onStore = (st: GameState, prev: GameState) => {
    if (st.worldLoadedAt !== loadedAt) { loadedAt = st.worldLoadedAt; settle(); return; }
    if (!st.bossDefeated) before.slain = false; // awake again: slain together, it counts
    if (st.litShrines !== prev.litShrines || st.bossDefeated !== prev.bossDefeated) meet('world');
  };

  settle();
  return { talk, onStore, settle, stop: () => offs.forEach((off) => off()) };
}
