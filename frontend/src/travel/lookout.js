// lookout.js: the kite on the watchtower, as rules: when it is taken, what the player is told on the way, and the first
// leap, which opens the kite by itself so that nobody's first flight is a fall. Each player has their own (gear.js).
import { useGameStore } from '../store/useGameStore';
import { WATCHTOWER } from '../world/hubLayout.js';

const TELL_WITHIN_M = 7, FLY_WORD_M = 90;

/** Metres of `p` from the tower on the ground plane. */
const away = (p) => Math.hypot(p.x - WATCHTOWER.x, p.z - WATCHTOWER.z);
/** Whether feet at `p` stand on the tower's floor or its board. */
export const onLookout = (p) => p.y > WATCHTOWER.y + WATCHTOWER.floor - 0.4 && p.y < WATCHTOWER.y + WATCHTOWER.floor + 2.4
  && Math.abs(p.z - WATCHTOWER.z) < WATCHTOWER.half + 0.3 && p.x < WATCHTOWER.x + WATCHTOWER.half + 0.3 && p.x > WATCHTOWER.tip.x - 0.4;

/** Feet at `p` reach the kite, where it hangs over the middle of the floor. */
export const reachesKite = (p) => onLookout(p) && Math.hypot(p.x - WATCHTOWER.x, p.z - WATCHTOWER.z) < 1.25;

/** What the player should be told now: 'climb', 'leap', 'fly', 'again' or null. `has` a kite, `flown` it before, `first` in the air on
 *  their first flight, `landed` from it just now. */
export function lookoutWord(p, { has, flown, first, landed }) {
  if (first) return away(p) < FLY_WORD_M ? 'fly' : null;
  if (landed) return 'again';
  if (!has) {
    const l = WATCHTOWER.ladder;
    return Math.hypot(p.x - l.x, p.z - l.z) < TELL_WITHIN_M && p.y > l.y - 2 && p.y < l.y + l.top + 1 ? 'climb' : null;
  }
  return !flown && onLookout(p) ? 'leap' : null;
}

/** Take it. */
export function takeKite() {
  const s = useGameStore.getState();
  if (s.travelGear.glider) return false;
  useGameStore.setState({ travelGear: { ...s.travelGear, glider: true } });
  return true;
}

/** The first flight of all is made: from here on a leap is only a leap. */
export function noteFlown() {
  const s = useGameStore.getState();
  if (!s.travelGear.flown) useGameStore.setState({ travelGear: { ...s.travelGear, flown: true } });
}

/** Whether the kite opens by itself this frame: the first leap off the board, once it has become a fall. */
export const opensItself = (p, vy, flown) => !flown && vy < -3 && p.x < WATCHTOWER.x - WATCHTOWER.half - 0.3 && away(p) < 12 && p.y > WATCHTOWER.y + 3;
