// small.ts: whether the picture is made for a phone or a tablet, and the files that come in two sizes for it. It asks for nothing, so that what runs before the game is there may ask.

/** A browser that closes a page which holds too much: a phone's or a tablet's. `?grass=small` has it so anywhere. */
export const SMALL = (globalThis.matchMedia?.('(pointer: coarse)')?.matches ?? false) || /[?&]grass=small/.test(globalThis.location?.search ?? '');

/** The great mountain's pictures: render/fetchAhead.ts brings them before the first picture of the world, as there is nothing in it that is seen from farther. */
export const rangeFile = (name: 'paint' | 'light' | 'seams') => `/range/${name}${SMALL ? '.small' : ''}.avif`;
