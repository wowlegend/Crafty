// caster.ts: the player as a holder of elements: which one was cast last, how long the blade keeps it, what casting costs.
import { useGameStore } from '../store/useGameStore.jsx';
import { worldNow } from '../game/worldClock.ts';
import { weaponMoves } from '../game/weapons.ts';
import { heldBlade } from '../render/heldItems.ts';
import { castOf, elementOfArt, SPELL, type Cast } from './elements.ts';

/** How long a blade keeps the element of a spell just cast, and that of one it was sheathed in (the Sheathe rune). */
const HOLD_MS = 7000;
let el: Cast | null = null;
let until = 0;
let since = 0;

/** The element last cast, which the store keeps as the active spell. */
export const inHand = (): Cast => castOf(useGameStore.getState().activeSpell);
export function takeInHand(e: Cast) {
  const s = useGameStore.getState();
  if (s.activeSpell !== SPELL[e]) s.setActiveSpell(SPELL[e]);
}

/** Light the blade. */
export function lightBlade(e: Cast, ms = HOLD_MS) {
  if (el !== e || worldNow() >= until) since = worldNow();
  el = e;
  until = worldNow() + ms;
}
/** A break takes it out. */
export function emptyBlade() { until = 0; }

const born = () => elementOfArt(weaponMoves(useGameStore.getState().equipment?.weapon).art);
/** How brightly a weapon that was made with an element shows it, beside one that a spell has lit. */
export const BORN = 0.35;
/** Whether a spell has lit the blade. */
export const bladeLit = () => worldNow() < until && el !== null;
/** What the weapon in hand holds now: what was cast, else what it is made of. */
export const bladeHolds = (): Cast | null => (worldNow() < until && el ? el : born());
/** What it is seen and heard to burn with: nothing on a wand or an empty hand. */
export const bladeBurns = (): Cast | null => (heldBlade(useGameStore.getState().equipment?.weapon) ? bladeHolds() : null);
/** For drawing: how strongly it glows, 0 to 1, and since when. */
export function bladeGlow() {
  const now = worldNow();
  if (now >= until || !el) return { el: born(), glow: born() ? BORN : 0, since: 0 };
  return { el, glow: Math.min(1, (now - since) / 160) * Math.min(1, (until - now) / 900), since };
}

/** Steel feeds mana: a swing that lands, a break that bursts something. */
export const MANA = Object.freeze({ swing: 4, burst: 10 });
export const feed = (n: number) => useGameStore.getState().restoreMana?.(n);
