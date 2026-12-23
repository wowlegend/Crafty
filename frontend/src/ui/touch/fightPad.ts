// Where the right thumb's buttons stand for the new fight: the attack under the thumb, and four round it on one arc, so each is
// the same reach away and none needs a look. The drawing (FightPadView.tsx) and the areas a finger lands on read the same places.
import type { CSSProperties } from 'react';
import type { ElementId } from '../powers/roster.ts';

const ATTACK = { right: 68, size: 88 };
const FROM_BOTTOM = 'calc(11% + 44px)'; // the attack's middle
/** A button `r` px from the attack's middle, `deg` round from its right, counted anticlockwise. */
const round = (deg: number, r: number, size: number): CSSProperties => {
  const a = (deg * Math.PI) / 180, right = Math.round(ATTACK.right - r * Math.cos(a) - size / 2), up = Math.round(r * Math.sin(a) - size / 2);
  return { right: `calc(env(safe-area-inset-right, 0px) + ${right}px)`, bottom: `calc(${FROM_BOTTOM} + ${up}px)`, width: size, height: size };
};

export const FIGHT_PAD = {
  attack: round(0, 0, ATTACK.size),
  power: round(196, 104, 66),
  guard: round(154, 104, 62),
  dodge: round(113, 104, 62),
  jump: round(72, 104, 62),
  /** The full fire, only while it is full, and the hook, for who owns one: the outer arc. */
  awaken: round(127, 186, 76),
  hook: round(97, 180, 56),
} satisfies Record<string, CSSProperties>;

/** The flick that picks an element, and how far the thumb must go for it. */
export const FLICK: Record<ElementId, readonly [x: number, y: number]> = { fire: [0, -1], frost: [-1, 0], storm: [1, 0], void: [0, 1] };
export const FLICK_PX = 26;

/** PURE. The element a thumb that has moved (dx, dy) from where it pressed is asking for, or null while it has not gone far enough. */
export function flicked(dx: number, dy: number): ElementId | null {
  if (Math.hypot(dx, dy) < FLICK_PX) return null;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'frost' : 'storm';
  return dy < 0 ? 'fire' : 'void';
}
