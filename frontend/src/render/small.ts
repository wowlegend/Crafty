// small.ts: whether the picture is made for a phone, a tablet or a weak computer, and the files that come in two sizes for it. It asks for nothing, so that what runs before the game is there may ask.
import light from '../world/range/light.avif?url';
import lightSmall from '../world/range/light.small.avif?url';
import paint from '../world/range/paint.avif?url';
import paintSmall from '../world/range/paint.small.avif?url';
import seams from '../world/range/seams.avif?url';
import seamsSmall from '../world/range/seams.small.avif?url';

const WEAK_KEY = 'crafty_weak';
const wasWeak = () => { try { return globalThis.localStorage?.getItem(WEAK_KEY) === '1'; } catch { return false; } };
/** For the next visit: this one's card was measured, and the lowest tier is all it holds. */
export function keepWeak(weak: boolean) {
  try { if (weak) localStorage.setItem(WEAK_KEY, '1'); else localStorage.removeItem(WEAK_KEY); } catch { /* a full or private store: the memory alone tells */ }
}

/** A browser that closes a page which holds too much, a phone's or a tablet's, and a computer of four gigabytes or with a card that holds the lowest tier only: its card
 *  has as much to do with the corners of bodies as with their points. `?grass=small` has it so anywhere. */
export const SMALL = (globalThis.matchMedia?.('(pointer: coarse)')?.matches ?? false) || /[?&]grass=small/.test(globalThis.location?.search ?? '')
  || ((globalThis.navigator as { deviceMemory?: number } | undefined)?.deviceMemory ?? 8) < 6 || wasWeak();

/** The great mountain's pictures: render/fetchAhead.ts brings them before the first picture of the world, as there is nothing in it that is seen from farther. */
const RANGE = { light: SMALL ? lightSmall : light, paint: SMALL ? paintSmall : paint, seams: SMALL ? seamsSmall : seams };
export const rangeFile = (name: keyof typeof RANGE) => RANGE[name];
