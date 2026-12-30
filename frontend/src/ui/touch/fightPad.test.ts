import { describe, expect, it } from 'vitest';
import { DRINK_LOW, FANS, FIGHT_PAD, petalAt, reaching } from './fightPad.ts';
import { hudMode } from '../hudLayout.ts';
import { ELEMENTS } from '../powers/roster.ts';

const at = (style: { right?: unknown; bottom?: unknown; width?: unknown }, h: number) => {
  const size = style.width as number, px = (s: string) => Number(/([+-] ?-?\d+)px\)$/.exec(s)![1].replace(/\s/g, '').replace('+-', '-'));
  return { right: px(style.right as string) + size / 2, up: Math.max(Math.min(h * 0.11 + 44, h * 0.31 - 34), 68) + px(style.bottom as string) + size / 2, r: size / 2 };
};

describe('the fight\'s buttons', () => {
  it('keep clear of one another, of the screen\'s edge and of the stick, on a phone either way up and an iPad', () => {
    for (const [w, h] of [[390, 844], [375, 667], [844, 390], [956, 330], [812, 320], [820, 1180], [1180, 820]]) {
      const low = hudMode(w, h, true) === 'short', fan = FANS[low ? 'beside' : 'under'];
      const all = [...Object.entries(low ? { ...FIGHT_PAD, drink: DRINK_LOW } : FIGHT_PAD), ...ELEMENTS.map((e) => [e, petalAt(fan[e])] as const)].map(([id, s]) => ({ id, ...at(s, h) }));
      const petal = (id: string) => ELEMENTS.some((e) => e === id); // up only while one chooses: it may stand closer
      for (const a of all) {
        expect(a.right - a.r, `${a.id} off the right of ${w}x${h}`).toBeGreaterThanOrEqual(4);
        expect(a.up - a.r, `${a.id} off the foot of ${w}x${h}`).toBeGreaterThanOrEqual(petal(a.id) ? 2 : 6);
        for (const b of all) if (a.id < b.id) expect(Math.hypot(a.right - b.right, a.up - b.up), `${a.id} on ${b.id}`).toBeGreaterThan(a.r + b.r + (petal(a.id) || petal(b.id) ? 2 : 4));
        const r = h < 372 ? 61 : 74, stick = { x: w * 0.07 + r, y: (h < 372 ? 12 : h * 0.13) + r }; // theme/hud.css --stick
        expect(Math.hypot(w - a.right - stick.x, a.up - stick.y), `${a.id} on the stick at ${w}x${h}`).toBeGreaterThan(a.r + r);
      }
    }
  });

  it('a thumb is after an element only on its way to one or on it, and a flame swept to either side passes them all', () => {
    for (const fan of Object.values(FANS)) {
      for (const e of ELEMENTS) {
        const [x, y] = fan[e];
        expect(reaching(x, -y, fan, ELEMENTS)).toBe(e);
        expect(reaching(x / 4, -y / 4, fan, ELEMENTS)).toBe(true);
        if (e !== 'fire') expect(reaching(x, -y, fan, ['fire']), 'one that is not there yet').not.toBe(e);
      }
      for (const x of [-160, -60, -14, 14, 60, 160]) for (const y of [-0.06, 0, 0.06]) expect(reaching(x, x * y, fan, ELEMENTS), `${x}`).toBe(false);
    }
  });
});
