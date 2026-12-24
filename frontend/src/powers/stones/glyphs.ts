// glyphs.ts: the picture on a stone: a rune's own, or that of a bargain, drawn as the game's other icons are (ui/primitives/glyphs.ts says how).
import type { Glyph } from '../../ui/primitives/glyphs.ts';
import { RUNE_GLYPHS } from '../../ui/powers/runeGlyphs.ts';
import type { Choice } from '../book.ts';
import { isCurse, type Curse } from '../curses.ts';

const CURSE_GLYPHS: Readonly<Record<Curse, Glyph>> = {
  // A drop with a drop cut out of it.
  blood: [['m16 2.4 8.4 13.4c2.6 5.4-1.2 13.8-8.4 13.8z', 2], ['m16 2.4-8.4 13.4c-2.6 5.4 1.2 13.8 8.4 13.8zm0 9.8v12.6c-4.2-.2-5.8-4.4-4.4-7.4z', 1]],
  // A brazier gone out, and one thread of smoke.
  ash: [['m5 17.6h11v4.6h-8.4zm3.6 6h7.4v6h-4.6z', 1], ['m16 17.6h11l-2.6 4.6h-8.4zm0 6h7.4l-2.8 6h-4.6z', 2], ['m14.6 15.6c-3.4-2.6 3.8-5 .6-8-1.6-1.6-.4-3.6 1.6-5.2-.6 2.2 0 2.8 1.2 4.2 2.8 3.4-2.6 5.4-.6 9z', 3]],
  // Two feet that have grown roots.
  rooted: [['m8.6 3h5.4v13.4l-1.8 3v4l-3 6h-2.4l1.8-6.4-4.6 4.4-1.6-1.4 6.2-6.6z', 1], ['m23.4 3h-5.4v13.4l1.8 3v4l3 6h2.4l-1.8-6.4 4.6 4.4 1.6-1.4-6.2-6.6z', 2]],
  // Somebody very small beside a boot.
  small: [['m13.6 2.4h11v14.8l5 4v6h-16z', 2], ['m5.4 18.4h4.2v4h-4.2zm-1.6 5h7.4v3.4h-1.4v2.8h-4.6v-2.8h-1.4z', 1], ['m13.6 28.2h16v1.4h-16z', 3]],
  // Lightning, and the ring it falls in.
  followed: [['m18.6 2.4-9.4 13h5.4l-2.6 9.4 10.4-13.6h-5.6z', 1], ['m9.4 22.2-5.6 2.4 5 3.4 7.2 1.4 7.2-1.4 5-3.4-5.6-2.4-.8 1.4 2.6 1-3 1.6-5.4.8-5.4-.8-3-1.6 2.6-1z', 2]],
  // A fist that has gone through the ground.
  arm: [['m10 8.4h4v-3h4v1.6h4v4l-2 6.6h-8l-2-4z', 1], ['m22 7h3v7l-3 4.6h-2l2-7.6zm-10.4-4.6h2.4v3h-2.4zm6.4 0h2.6v3h-2.6z', 2], ['m3 20.4 7-1 3 3 3-2.4 3.4 2.6 3-3.2 6.6 1-4.4 3 2 4.2-6-1.6-1.6 3.6-3-3.8-4.6 3-.4-4.4-6 .6 2.4-2.6z', 2]],
  // A heart with teeth.
  hungry: [['m16 9-3-5h-6l-4.4 5.4 1.6 7 3.4-2 2 3 3-3.4 3.4 3z', 1], ['m16 9 3-5h6l4.4 5.4-1.6 7-3.4-2-2 3-3-3.4-3.4 3z', 2], ['m6.4 19.4 9.6 10.2 9.6-10.2-2.4-.6-2 2.2-2.6-2.6-2.6 2.8-2.6-2.8-2.6 2.6-2-2.2z', 1]],
};
export const glyphOf = (c: Choice): Glyph => (isCurse(c) ? CURSE_GLYPHS[c] : RUNE_GLYPHS[c]);
export const curseGlyph = (c: Curse) => CURSE_GLYPHS[c];
