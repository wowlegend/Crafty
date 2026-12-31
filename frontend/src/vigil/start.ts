// start.ts: a page opened to hold the night (`?hold`): it plays the last world that is held so, or makes one, with the dark a few breaths away and one log beside the
// fire. No film, no first fight and no story stand before it. A friend's page is told by the world it joins (net/session.ts), and never comes by here.
import { FIRST_EVENING_S, FRESH, lays, PACE } from '../game/vigil.ts';
import { BEATS, story } from '../game/road.ts';
import { GAME_UNITS_PER_SECOND, HALF_CYCLE_UNITS } from '../game/dayNight.ts';
import { bootNoteWaits, writeBootNote } from '../game/worldBoot.ts';
import { listWorlds, readWorld } from '../game/worldSaves.ts';
import { sessionStore } from '../game/worldSwitch.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { HUB_FIRE, HUB_FOOT_Y } from '../world/hubLayout.ts';

export const askedToHold = typeof location !== 'undefined' && new URLSearchParams(location.search).has('hold');

/** `load` is the page's own start (startGame.tsx). */
export function startHolding(load: () => void) {
  const session = sessionStore(), store = useGameStore;
  // The tab is on its way to a world by its own note: that one is played, and the address no longer asks for another.
  if (session && bootNoteWaits(session)) {
    load();
    if (!store.getState().vigil) history.replaceState(null, '', location.pathname);
    return;
  }
  const last = session ? listWorlds().find((w) => readWorld(w.id)?.game_state?.vigil) : null;
  if (last) writeBootNote(session!, { world: last.id });
  load();
  const s = store.getState();
  if (s.vigil) return;
  if (s.continueWorld || s._sessionWorldId) s.startNewWorld(null);
  story.vigil = true;
  const beside = { x: HUB_FIRE.x + 2, y: HUB_FOOT_Y + 0.35, z: HUB_FIRE.z + 2.6 };
  store.setState({
    vigil: lays(FRESH, 'log', beside), hearthLit: true, hearthFlame: 1, continueWorld: null, bootHeld: null, _bootAttempt: null,
    questSpine: { index: BEATS.length }, gameTime: HALF_CYCLE_UNITS - FIRST_EVENING_S * GAME_UNITS_PER_SECOND * PACE.day, isDay: true,
  });
}
