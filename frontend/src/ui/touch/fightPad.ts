// Where the right thumb's buttons stand: the attack under the thumb, four round it close enough that none needs a look, and
// what comes and goes outside those. No two of the squares a finger lands on meet, at any size (tests/e2e/hud-at-rest.spec.js).
import type { CSSProperties } from 'react';
import type { HudMode } from '../hudMode.ts';
import type { ElementId } from '../powers/roster.ts';

// The attack's middle. On a screen as low as a phone's on its side inside Safari's bars it goes down towards the edge, so
// what stands over it keeps clear of the coins and the view (tests/e2e/hud-at-rest.spec.js).
const RIGHT = 69, FROM_BOTTOM = 'max(min(11% + 44px, 31% - 34px), 68px)';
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
  awaken: at(-98, 105, 68),
  /** A flask, while they are hurt. */
  drink: at(-107, 167, 48),
  hook: at(-29, 158, 56),
  bind: at(38, 156, 52),
} satisfies Record<string, CSSProperties>;

/** The flask where the map and the coins come down over the pad, on a phone on its side: beside the full fire's place and over the elements'. In its
 *  own it lay on the coins, half under the map, and a new player died there with five flasks in the bag. */
export const DRINK_LOW: CSSProperties = at(-159, 138, 48);

/** How far across one of the four elements is, and where each stands while they are up: px right of the power's middle and over it. On a phone
 *  on its side there is no room under the button, so they stand left of the guard, where a thumb that sweeps a flame from side to side passes
 *  under them; everywhere else they lie in a row under it, over the belt of blocks. Nothing that fights is ever under one, so they can stay up. */
export const PETAL = 50;
export type Fan = Readonly<Record<ElementId, readonly [x: number, y: number]>>;
export const FANS: Readonly<Record<'beside' | 'under', Fan>> = {
  beside: { fire: [-117, 59], frost: [-63, 59], storm: [-117, 113], void: [-63, 113] },
  under: { fire: [-108, -60], frost: [-54, -60], storm: [0, -60], void: [54, -60] },
};
export const petalAt = ([x, y]: Fan[ElementId]): CSSProperties => at(-98 + x, -30 + y, PETAL);

/** How far the elements reach from the right edge, px, while they stand beside the guard. */
const REACH = RIGHT + 98 - Math.min(...Object.values(FANS.beside).map(([x]) => x)) + PETAL / 2;
/** The button that says what Talk would do here (ui/hud/ActPrompt.tsx), where a phone has no room to spare: it lies over the touch layer, so an element that
 *  came up under it could not be taken. On its side it hangs over the belt, between the stick and the elements, close under the sight, and grows down when
 *  its words need a second line; upright it stands on the elements' row, at the left edge. Elsewhere theme/hud.css says where, clear of them all. */
export const ACT_AT: Partial<Record<HudMode, CSSProperties>> = {
  short: {
    right: `calc(env(safe-area-inset-right, 0px) + ${REACH + 7}px)`, bottom: 'auto', top: 'max(50% + 25px, 100% - var(--b) - 123px)',
    maxWidth: `calc(100vw - env(safe-area-inset-right, 0px) - ${REACH + 7}px - max(env(safe-area-inset-left, 0px), var(--stick-in, 7vw)) - var(--stick, 148px) - 8px)`,
  },
  phone: { bottom: `max(var(--b) + 54px, ${FROM_BOTTOM} + ${-30 + FANS.under.fire[1] + PETAL / 2 + 4}px)` },
};
/** The line that says whose connection broke (net/ui/CoopLayer.tsx) stands over the sight, since that button and the kite's hint are under it. On a phone it is small, over an
 *  upright one's hero and under the friends' names; on its side it keeps between the news and what the right thumb is offered. */
export const MENDING_AT: Readonly<Record<HudMode, CSSProperties>> = {
  keys: { top: 'auto', bottom: 'calc(50% + 30px)' },
  tall: { top: 'auto', bottom: 'calc(50% + 30px)' },
  phone: { top: 'auto', bottom: 'calc(50% + 22px)', fontSize: 15 },
  short: { top: 'auto', bottom: 'calc(50% + 22px)', fontSize: 15, maxWidth: `calc(100vw - 2 * max(env(safe-area-inset-right, 0px) + ${RIGHT + 98 + 34 + 6}px, var(--l) + 230px))` },
};

/** The card of a creature that went home, once it stands aside (ui/hud/Friend.tsx). It has a button, and the thumb's own lie over it and would take the press: on its side a phone
 *  has it left of the flask and the view, upright it has it left of the view. */
export const ASIDE_AT: Partial<Record<HudMode, CSSProperties>> = {
  short: { right: `calc(env(safe-area-inset-right, 0px) + ${RIGHT + 159 + 48 / 2 + 12}px)`, top: 'calc(var(--t) + 32px)', maxWidth: '280px' },
  phone: { right: 'calc(env(safe-area-inset-right, 0px) + 78px)', top: 'calc(var(--t) + 150px)', maxWidth: 'min(330px, 100vw - 90px)' },
};

/** A thumb rests until it has gone this far. */
export const REST_PX = 12;
/** Off the way to the outermost of them by more than this, a thumb is not going to any. */
const WIDE = 0.3;

/** PURE. What a thumb that pressed the power and has moved (dx, dy), y down as the screen has it, is after among the elements in `open`: the one it
 *  is on, true while it is only on its way to them, false when it goes elsewhere: then it aims. */
export function reaching(dx: number, dy: number, fan: Fan, open: readonly ElementId[]): ElementId | boolean {
  let way = false;
  for (const e of open) {
    const [x, y] = fan[e], off = Math.abs(Math.atan2(-dy, dx) - Math.atan2(y, x));
    if (Math.hypot(dx - x, -dy - y) <= PETAL / 2 + 3) return e;
    if (Math.min(off, 2 * Math.PI - off) < WIDE && Math.hypot(dx, dy) < Math.hypot(x, y)) way = true;
  }
  return way;
}
