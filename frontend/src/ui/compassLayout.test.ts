import { expect, it } from 'vitest';
import { bearingTo, GAP_PX, layoutCompass, type Marker, type MarkerKind } from './compassLayout.ts';

const DEG = Math.PI / 180, STRIP = 280, INSET = 4;
type Put = [id: string, kind: MarkerKind, degrees: number, labelWidth: number, followed?: boolean];
const mark = ([id, kind, degrees, labelWidth, followed]: Put): Marker => ({ id, kind, bearing: degrees * DEG, labelWidth, ...(followed && { followed }) });
const lay = (marks: Put[], { heading = 0, stripPx = STRIP } = {}) => layoutCompass(marks.map(mark), { heading: heading * DEG, fov: Math.PI, stripPx });

it('stands at its bearing from where the player looks, across the wrap too: north is -Z, east +X', () => {
  expect([bearingTo(0, -10, 0, 0), bearingTo(10, 0, 0, 0)]).toEqual([0, 90 * DEG]);
  expect(lay([['home', 'home', 45, 0]])[0].x).toBeCloseTo(STRIP * 0.75);
  expect(lay([['home', 'home', 179, 0]], { heading: -179 })[0].x).toBeCloseTo(STRIP / 2 - (2 / 180) * STRIP);
});

it('of labels that would touch, the more important shows, and every point stays', () => {
  const widths = { boss: 60, home: 62, shrine: 70, a: 40, b: 44 } as Record<string, number>;
  const out = lay([['a', 'npc', 2, 40], ['shrine', 'shrine', 4, 70], ['b', 'npc', 6, 44], ['home', 'home', 8, 62], ['boss', 'boss', 10, 60]]);
  expect(out).toHaveLength(5);
  expect(out[0]).toMatchObject({ id: 'boss', labelVisible: true });
  const shown = out.filter((m) => m.labelVisible);
  for (const p of shown) for (const q of shown) if (p !== q) expect(Math.abs(p.labelX - q.labelX)).toBeGreaterThanOrEqual((widths[p.id] + widths[q.id]) / 2 + GAP_PX - 0.02);
  // On a strip where a degree is a pixel: 2 px between the two, then 5.
  expect([42, 45].map((apart) => lay([['home', 'home', 0, 40], ['a', 'npc', apart, 40]], { stripPx: 180 })[1].labelVisible)).toEqual([false, true]);
});

it('what is behind the player is not shown, but for the place followed and what they must turn to, which wait at the nearer edge', () => {
  const out = lay([['siege:0', 'siege', 170, 30], ['siege:1', 'siege', -150, 30], ['chest', 'chest', 180, 30], ['home', 'home', 135, 50], ['shrine', 'shrine', 120, 40, true]]);
  expect(out.map(({ id, pinned, x }) => [id, pinned, x])).toEqual([['shrine', 'right', STRIP - INSET], ['siege:0', 'right', STRIP - INSET], ['siege:1', 'left', INSET]]);
  expect(out[0].labelVisible).toBe(true);
  // The followed one had the edge first: a pinned label moves over, since words elsewhere tell the player to look for it.
  expect(out[1]).toMatchObject({ labelVisible: true, labelX: STRIP - 20 - (40 + 30) / 2 - GAP_PX });
});

it('a label at the edge stays whole on the strip', () => {
  const [m] = lay([['edge', 'shrine', 89, 60]]);
  expect([m.labelX, m.x > STRIP - 30]).toEqual([STRIP - 30, true]);
});
