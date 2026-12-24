import { describe, expect, it } from 'vitest';
import { FIGHT_PAD, FLICK, FLICK_PX, flicked } from './fightPad.ts';

const at = (style: { right?: unknown; bottom?: unknown; width?: unknown }, h: number) => {
  const size = style.width as number, px = (s: string) => Number(/([+-] ?-?\d+)px\)$/.exec(s)![1].replace(/\s/g, '').replace('+-', '-'));
  return { right: px(style.right as string) + size / 2, up: Math.max(Math.min(h * 0.11 + 44, h * 0.31 - 34), 68) + px(style.bottom as string) + size / 2, r: size / 2 };
};

describe('the fight\'s buttons', () => {
  it('keep clear of one another, of the screen\'s edge and of the stick, on a phone either way up and an iPad', () => {
    for (const [w, h] of [[390, 844], [375, 667], [844, 390], [956, 330], [812, 320], [820, 1180], [1180, 820]]) {
      const all = Object.entries(FIGHT_PAD).map(([id, s]) => ({ id, ...at(s, h) }));
      for (const a of all) {
        expect(a.right - a.r, `${a.id} off the right of ${w}x${h}`).toBeGreaterThanOrEqual(4);
        expect(a.up - a.r, `${a.id} off the foot of ${w}x${h}`).toBeGreaterThanOrEqual(6);
        for (const b of all) if (a.id < b.id) expect(Math.hypot(a.right - b.right, a.up - b.up), `${a.id} on ${b.id}`).toBeGreaterThan(a.r + b.r + 4);
        const r = h < 372 ? 61 : 74, stick = { x: w * 0.07 + r, y: (h < 372 ? 12 : h * 0.13) + r }; // theme/hud.css --stick
        expect(Math.hypot(w - a.right - stick.x, a.up - stick.y), `${a.id} on the stick at ${w}x${h}`).toBeGreaterThan(a.r + r);
      }
    }
  });

  it('a flick picks the element that way, and a resting thumb none', () => {
    for (const [element, [x, y]] of Object.entries(FLICK)) expect(flicked(x * (FLICK_PX + 4), y * (FLICK_PX + 4) + 1)).toBe(element);
    expect(flicked(9, -12)).toBeNull();
  });
});
