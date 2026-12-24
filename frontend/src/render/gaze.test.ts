import { expect, it } from 'vitest';
import { Group, Object3D, Vector3 } from 'three';
import { blinkAt, eyesOf, SHUT, speak, stepGaze } from './gaze.ts';

function face(seed = 1) {
  const root = new Group();
  for (const n of ['eye_L', 'eye_R', 'lid_L', 'lid_R']) { const b = new Object3D(); b.name = n; root.add(b); }
  let s = seed;
  const g = eyesOf(root, () => (s = (s * 16807) % 2147483647) / 2147483647)!;
  /** Which way the left eye looks, and how far its lid is down. */
  const now = () => { const d = new Vector3(0, 0, 1).applyQuaternion(g.eyes[0].quaternion); return { yaw: Math.atan2(d.x, d.z), pitch: -Math.asin(d.y), lid: 2 * Math.asin(g.lids[0].quaternion.x) }; };
  return { root, g, now };
}

it('eyes rest on what is looked at, within what an eye can turn, and never quite still', () => {
  const { g, now } = face(), seen: number[] = [];
  for (let i = 0; i < 600; i++) { stepGaze(g, 1 / 60, 0.2, 0.1); if (i > 60) seen.push(now().yaw); }
  expect(Math.max(...seen.map((y) => Math.abs(y - 0.2)))).toBeLessThan(0.06);
  expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(0.02);
  for (let i = 0; i < 60; i++) stepGaze(g, 1 / 60, 1.4, 0);
  expect(now().yaw).toBeLessThan(0.5); // the rest is the head's to turn
});

it('they blink every few seconds, all the way, and are open in between', () => {
  const { g, now } = face(7);
  let blinks = 0, open = 0, was = 0;
  for (let i = 0; i < 60 * 120; i++) { stepGaze(g, 1 / 60, 0, 0); const { lid } = now(); if (lid > SHUT * 0.8 && was <= SHUT * 0.8) blinks++; if (lid < 0.2) open++; was = lid; }
  expect(blinks).toBeGreaterThan(18);
  expect(blinks).toBeLessThan(80);
  expect(open / (60 * 120)).toBeGreaterThan(0.9);
  expect([blinkAt(0), blinkAt(1)]).toEqual([0, 0]);
});

it('a mouth moves while they speak, and shuts when they are done', () => {
  const { root } = face(), jaw = new Object3D();
  jaw.name = 'jaw'; root.add(jaw);
  const g = eyesOf(root)!, open: number[] = [];
  for (let t = 0; t < 2; t += 1 / 60) { speak(g, t); open.push(2 * Math.asin(jaw.quaternion.x)); }
  expect(Math.max(...open)).toBeGreaterThan(0.08);
  expect(Math.min(...open)).toBeCloseTo(0, 5); // never up into the skull
  speak(g, null);
  expect(jaw.quaternion.x).toBe(0);
});

it('a body with no such joints has none', () => { expect(eyesOf(new Group())).toBeNull(); });
