// questSpineRun.js — the quest spine in the running game (night/questSpine.js holds its rules). Installed by
// night/night.js: it keeps the store's questSpine safe, moves it on the game's own events, and answers a Talk to a
// villager (input/talk.js, through the store's spineTalk) with the beat's line on the dialogue card.
import {
  currentBeat, sanitizeSpine, talkAction, accept, handIn, onEvent, isGateKill,
} from './questSpine.js';

/** How long after an offer a second Talk to the same giver takes the beat on, ms on the page clock. Long enough to read
 *  the line, short enough that a Talk minutes later reads the offer again instead of taking it unseen. */
export const OFFER_TAKE_MS = 15000;

/**
 * @param deps.getState / deps.setState the store's
 * @param deps.on (name, fn) -> off, the event bus's (game/eventBus.js on)
 * @param deps.events the bus's EVENTS
 * @param deps.now () -> ms, the page clock
 */
export function makeQuestSpine({ getState, setState, on, events, now }) {
  const spine = () => getState().questSpine;
  const write = (next) => { if (next !== spine()) setState({ questSpine: next }); };
  const card = (mode, index, who) => setState({ spineCard: { mode, index, who, at: now() } });

  /** The saved record made safe, from the loaded quest log's claims for a save that predates the spine. */
  const settle = () => {
    const s = getState();
    write(sanitizeSpine(s.questSpine, s.questState?.completedQuestIds));
  };

  /** An event that may meet the taken beat; says so once when it does. */
  const meet = (event) => {
    const before = spine();
    if (!before || !before.accepted || before.done) return;
    const next = onEvent(before, event, getState());
    if (next === before) return;
    write(next);
    const beat = currentBeat(next);
    getState().addNotification?.('spine.met', 'quest', { vars: { who: { key: `spine.who.${beat.giver}` } } });
  };

  /** A Talk to the villager of `role` named `who`: 'took' when the story answered it (an offer, a take, a hand-in), 'wait'
   *  when the beat is theirs and still open (the card reminds; the villager's own action follows), else null. */
  const talk = (role, who) => {
    let s = spine();
    if (!s) return null;
    let action = talkAction(s, role);
    if (!action) return null;
    // Already done when it is asked for: it is thanked for, not asked.
    if (action === 'offer' && currentBeat(s).standing?.(getState())) { s = accept(s, getState()); action = 'handIn'; }
    const shown = getState().spineCard;
    if (action === 'offer') {
      const seen = shown && shown.mode === 'offer' && shown.index === s.index && now() - shown.at < OFFER_TAKE_MS;
      if (!seen) { card('offer', s.index, who); return 'took'; }
      write(accept(s, getState()));
      card('taken', s.index, who);
      return 'took';
    }
    if (action === 'handIn') {
      const beat = currentBeat(s);
      write(handIn(s));
      const st = getState();
      if (beat.xp) st.grantXP?.(beat.xp, 'Quest');
      if (beat.coins) st.addCoins?.(beat.coins);
      card('done', s.index, who);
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
  const onStore = (st, prev) => {
    if (st.worldLoadedAt !== loadedAt) { loadedAt = st.worldLoadedAt; settle(); return; }
    if (st.litShrines !== prev.litShrines || st.bossDefeated !== prev.bossDefeated) meet('world');
  };

  settle();
  return { talk, onStore, settle, stop: () => offs.forEach((off) => off()) };
}
