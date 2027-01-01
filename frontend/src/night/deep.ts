// deep.ts: the steps of the dark in the running game (game/dark.ts). A press on the page is a request, and the world's leader writes it, by day alone; a night
// held for the first time on a step is told and paid on every page, each to its own player. Strength opens steps as a held night does: whoever has outgrown the
// nights they hold need not wait for one a day.
import type { StoreApi } from 'zustand';
import type { Flat } from '../types/place.ts';
import type { GameState } from '../store/gameState.ts';
import { leavesAt, MARK_EVERY, picked, prizeOf, STEPS } from '../game/dark.ts';
import { madeAtLeast, plusOf } from '../game/plus.ts';
import { getItemSlot } from '../game/equipment.ts';
import { owePrize } from '../game/crates.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.ts';
import { players as everyone } from '../net/players.ts';
import { GameMethods } from '../GameMethods.ts';
import { leadsWorld, onAct } from '../net/role.ts';
import { show } from '../powers/stage.ts';
import { suitsStep } from './might.ts';

/** Whoever chooses stands by the fire: this near, metres, for one whose word came by a slow line. */
const BY_FIRE_M = 14;
let openedOn = -1, far = false;
/** The morning's word on it, after a night that opened a deeper step or was the deepest there is; null when there is nothing new. */
export function morningWord(s: Pick<GameState, 'dark' | 'nightCount'>): 'dark.first' | 'dark.next' | 'dark.next.far' | 'dark.last' | null {
  if (openedOn !== s.nightCount) return null;
  return s.dark.step >= STEPS ? 'dark.last' : s.dark.step === 0 ? 'dark.first' : far ? 'dark.next.far' : 'dark.next';
}

/** Whether `now` is `was` after a night was held on a step for the first time: anything else that writes it is a load or a pick. */
const opens = (was: GameState, now: GameState) => now.dark.held.length === was.dark.held.length + 1 && now.worldSeed === was.worldSeed && now.nightCount === was.nightCount && !now.isDay && !!now.siege && now.gameStarted;

/** The weapon in hand has held the night on `step`: it is as strong as that from now on. Answers how that is told, or null where it was already. */
function takesIn(store: Pick<StoreApi<GameState>, 'getState' | 'setState'>, step: number) {
  const s = store.getState(), { weapon } = s.equipment;
  if (!weapon || getItemSlot(weapon) !== 'weapon' || plusOf(s.weaponTemper, weapon) >= step) return null;
  store.setState({ weaponTemper: madeAtLeast(s.weaponTemper, weapon, step) });
  return () => s.addNotification?.('dark.takesIn', 'reward', { vars: { item: weapon, n: step } });
}

/** So many steps at once are worth a word. */
const WORTH_A_WORD = 2;
/** The dark as the strength of whoever is here opens it, or null: once they have held a night, by day, where nobody else's world it is. */
function outgrown(s: GameState): GameState['dark'] | null {
  if (!s.dark.held.length && s.dark.open < 1 || !s.isDay || s.siege || s.dawnRush || s.vigil || !s.gameStarted || !s.worldDrawn || !leadsWorld()) return null;
  const open = suitsStep(s, everyone());
  return open > s.dark.open ? { ...s.dark, open } : null;
}

export function watchDeep(store: Pick<StoreApi<GameState>, 'getState' | 'setState' | 'subscribe'>, { fellAt }: { fellAt: () => Flat }) {
  onAct('night.dark', (a, by) => {
    const s = store.getState(), next = picked(s.dark, a?.step);
    if (!next || !s.isDay || s.dawnRush || !by || Math.hypot(by.x - HEARTH_BRAZIER.x, by.z - HEARTH_BRAZIER.z) > BY_FIRE_M) return;
    store.setState({ dark: next });
  });
  /** Whether `s` was strong enough for more steps, which are open now. */
  const grows = (s: GameState) => {
    const dark = outgrown(s);
    if (!dark) return false;
    store.setState({ dark });
    if (dark.open >= s.dark.open + WORTH_A_WORD) s.addNotification?.('dark.outgrown', 'reward', { vars: { n: dark.open } });
    return true;
  };
  const stop = store.subscribe((s, was) => {
    // All that outgrown asks of: a load brings a hero behind the title, and the day comes before its siege is over.
    if ((s.level !== was.level || s.equipment !== was.equipment || s.weaponTemper !== was.weaponTemper || s.maxHealth !== was.maxHealth || s.isDay !== was.isDay || s.worldDrawn !== was.worldDrawn || s.gameStarted !== was.gameStarted || s.siege !== was.siege) && grows(s)) return;
    if (s.dark === was.dark || !opens(was, s)) return;
    const { step } = s.dark;
    if (s.dark.open > was.dark.open || step >= STEPS) { openedOn = s.nightCount; far = s.dark.open > Math.max(was.dark.open, step + 1); }
    if (step < 1) return; // the first night held opens the page and no more
    const prize = prizeOf(step), at = fellAt();
    // After the lord's own fall has been seen.
    GameMethods.dropCrate?.([at.x, s.getMobFloor?.(at.x, at.z, HEARTH_Y + 20) ?? HEARTH_Y, at.z], 2.4, 'lord', { ...leavesAt(step), ...(prize === 'rare' && { least: prize }) });
    if (prize !== 'rare') store.setState({ crates: owePrize(s.crates, prize) });
    const grew = takesIn(store, step); // now, for a page may be shut before it is told
    setTimeout(() => {
      const mark = step % MARK_EVERY === 0;
      store.getState().addNotification?.(mark ? 'dark.opened.mark' : 'dark.opened', 'reward', { vars: { n: step } });
      grew?.();
      if (!mark) return;
      const p = { x: HEARTH_BRAZIER.x, y: HEARTH_Y + 0.4, z: HEARTH_BRAZIER.z };
      show('ring', 'void', p, 1400, 8); show('burst', 'fire', { ...p, y: p.y + 1.2 }, 900, 5);
      store.getState().playSpatialSound?.('powerTaken', [p.x, p.y, p.z], 1, 90);
    }, 5200);
  });
  grows(store.getState()); // the night's part of the game may come after Start
  return stop;
}
