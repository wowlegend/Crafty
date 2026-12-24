// questSpineRun.ts: how the story begins, in the running game (questSpine.ts holds what it is). Installed by night/night.ts: it
// keeps the store's questSpine safe, answers a Talk to a villager (input/talk.ts, through the store's spineTalk) with their
// words on the dialogue card, and moves on at the first dawn.
import type { StoreApi } from 'zustand';
import type { GameState, QuestSpine } from '../store/gameState.ts';
import type { EVENTS, on as listen } from '../game/eventBus.ts';
import { BEATS } from '../game/road.ts';
import { dragonFell, mended } from '../game/story.ts';
import { amongStrangers } from '../net/company.ts';
import { leadsWorld } from '../net/role.ts';
import { nightsSurvived } from '../game/bloodMoon.ts';
import { currentBeat, fromBefore, onward, PAYS, sanitizeSpine, spineAt } from './questSpine.ts';

export interface SpineDeps extends Pick<StoreApi<GameState>, 'getState' | 'setState'> {
  /** The event bus's own. */
  on: typeof listen;
  events: typeof EVENTS;
  /** The page clock, ms. */
  now: () => number;
}

export function makeQuestSpine({ getState, setState, on, events, now }: SpineDeps) {
  const spine = () => getState().questSpine;
  const write = (next: QuestSpine) => setState({ questSpine: next });
  /** A night their own world has seen through is one they held; a friend's world has nights they never saw. */
  const heldHere = (s: GameState) => leadsWorld() && nightsSurvived(s) > 0;
  const settle = () => {
    const s = getState(), safe = sanitizeSpine(s.questSpine, s.questState?.completedQuestIds);
    // A world further on than its villagers' story, from when that held nothing back. A world of this story may be further on too, and
    // is still owed what Mara and the night give.
    const past = leadsWorld() && fromBefore(s.questSpine) && (mended(s.missions) > 0 || dragonFell(s));
    write(past ? spineAt(BEATS.length) : spineAt(safe.index, safe.held || heldHere(s)));
    heldAlready();
  };

  /** The beat they stand at is behind them: it pays, and the story goes on. */
  const past = () => {
    const at = spine(), beat = currentBeat(at);
    if (!at || !beat) return;
    write(onward(at));
    const s = getState(), { xp, coins, gift } = PAYS[beat];
    if (gift) {
      s.addToInventory?.(gift, 1);
      if (!s.equipment.offhand) getState().equipItem?.('offhand', gift);
    }
    if (xp) s.grantXP?.(xp, 'Quest');
    if (coins) s.addCoins?.(coins);
  };
  const together = () => { if (getState().hearthFlame > 0) getState().addNotification?.('coop.world.dawn', 'quest'); };
  /** The first night was held: what was wrong all along, and what is to be done about it. */
  const held = () => { past(); if (amongStrangers()) together(); else setState({ missionCard: { id: 'story.dawn', over: getState().hearthFlame > 0 ? 'story.dawn.over' : 'story.dawn.over.out', title: 'story.dawn', text: 'story.dawn.text', at: now() } }); };
  /** Who held a night before the story asked for it, here or in a friend's world, holds no second one; told by day, for what is on at night is a night to hold. */
  const heldAlready = () => { const s = getState(), at = spine(); if (s.isDay && currentBeat(at) === 'night' && (at!.held || heldHere(s))) held(); };

  /** A Talk to the villager of `role` named `who`: 'took' when the story had something to say, else null. */
  const talk = (role: string | undefined, who: string): 'took' | null => {
    const s = getState(), at = spine(), beat = currentBeat(at);
    if (!at || !beat || PAYS[beat].giver !== role || s.hearthLit === false) return null;
    setState({ spineCard: { mode: 'done', index: at.index, who, at: now() } }); // before it pays: what a level brings is told after these words
    past();
    heldAlready();
    return 'took';
  };

  const off = on(events.dawn, () => { const at = spine(), beat = currentBeat(at); if (beat === 'night') held(); else if (beat) { if (!at!.held && amongStrangers()) together(); write(spineAt(at!.index, true)); } });
  let loadedAt = getState().worldLoadedAt;
  const onStore = (st: GameState) => { if (st.worldLoadedAt !== loadedAt) { loadedAt = st.worldLoadedAt; settle(); } };

  settle();
  return { talk, onStore, settle, stop: () => off() };
}
