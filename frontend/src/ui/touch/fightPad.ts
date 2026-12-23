// Where the right thumb's buttons stand: the attack under the thumb, four round it close enough that none needs a look, and
// what comes and goes outside those. No two of the squares a finger lands on meet, at any size (tests/e2e/hud-at-rest.spec.js).
import type { CSSProperties } from 'react';
import type { ElementId } from '../powers/roster.ts';

const RIGHT = 69, FROM_BOTTOM = 'calc(11% + 44px)'; // the attack's middle
/** A button whose middle is `x` px right of the attack's and `y` px over it. */
const at = (x: number, y: number, size: number): CSSProperties => ({
  right: `calc(env(safe-area-inset-right, 0px) + ${RIGHT - x - size / 2}px)`, bottom: `calc(${FROM_BOTTOM} + ${y - size / 2}px)`, width: size, height: size,
});

export const FIGHT_PAD = {
  attack: at(0, 0, 88),
  power: at(-98, -30, 64),
  guard: at(-96, 36, 60),
  dodge: at(-30, 94, 60),
  jump: at(35, 94, 60),
  /** The full fire, only while it is full, the hook, for who owns one, and the binding. */
  awaken: at(-96, 112, 68),
  hook: at(-29, 158, 56),
  bind: at(38, 156, 52),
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
