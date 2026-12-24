// small.ts: whether the picture is made for a phone or a tablet, and the files that come in two sizes for it. It asks for nothing, so that what runs before the game is there may ask.
import light from '../world/range/light.avif?url';
import lightSmall from '../world/range/light.small.avif?url';
import paint from '../world/range/paint.avif?url';
import paintSmall from '../world/range/paint.small.avif?url';
import seams from '../world/range/seams.avif?url';
import seamsSmall from '../world/range/seams.small.avif?url';

/** A browser that closes a page which holds too much: a phone's or a tablet's. `?grass=small` has it so anywhere. */
export const SMALL = (globalThis.matchMedia?.('(pointer: coarse)')?.matches ?? false) || /[?&]grass=small/.test(globalThis.location?.search ?? '');

/** The great mountain's pictures: render/fetchAhead.ts brings them before the first picture of the world, as there is nothing in it that is seen from farther. */
const RANGE = { light: SMALL ? lightSmall : light, paint: SMALL ? paintSmall : paint, seams: SMALL ? seamsSmall : seams };
export const rangeFile = (name: keyof typeof RANGE) => RANGE[name];
