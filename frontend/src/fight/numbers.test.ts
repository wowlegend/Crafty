// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ecs } from '../ecs/world.ts';
import type { Entity } from '../ecs/entity.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import * as n from './numbers.ts';

const said: string[] = [];
beforeEach(() => {
  said.length = 0;
  const ctx = new Proxy({}, { set: () => true, get: (_, k) => (k === 'fillText' ? (w: string) => said.push(w) : k === 'measureText' ? (w: string) => ({ width: w.length * 60 })
    : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ({})) });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
});
afterEach(() => { useGameStore.setState({ locale: 'en' }); for (const e of [...ecs.entities]) ecs.remove(e); n.marks.length = 0; vi.restoreAllMocks(); });

const body = (x = 0, z = -6) => ({ position: new THREE.Vector3(x, 0, z), bodyTop: 1.4 });
function fight(width = 1200, height = 700) {
  const drawn = n.makeNumbers(), eye = new THREE.PerspectiveCamera(60, width / height);
  eye.position.set(0, 1.2, 0);
  eye.updateMatrixWorld();
  return { ...n, drawn, run: (s: number) => { for (let t = 0; t < s; t += 1 / 60) drawn.step(1 / 60, eye, width, height); } };
}
const amounts = (marks: { amount: number; since: number }[]) => marks.filter((m) => m.amount && m.since < 0.62).map((m) => m.amount);

describe('what a blow took', () => {
  it('runs up in one number while the blows come quickly, and begins again after a pause', () => {
    const { showNumber, marks, run } = fight(), husk = body();
    showNumber(husk, 31); run(0.4); showNumber(husk, 28); run(0.4); showNumber(husk, 35);
    expect(amounts(marks)).toEqual([94]);
    run(1.2);
    expect(marks).toHaveLength(0);
    showNumber(husk, 12);
    expect(amounts(marks)).toEqual([12]);
  });
  it('a body that is nowhere, or a window with no size, stops nothing', () => {
    for (const [x, y, z] of [[NaN, 0, -6], [0, Infinity, -6], [0, -Infinity, -6], [0, NaN, NaN], [Infinity, 0, -6]]) {
      const { showNumber, showWord, marks, run } = fight();
      const lost = { position: new THREE.Vector3(x, y, z), bodyTop: 1.4 }, husk = body();
      showNumber(lost, 12, { type: 'fireball', small: true }); showWord(lost, 'counter'); showNumber(husk, 31);
      expect(() => run(0.3), `a body at ${x} ${y} ${z}`).not.toThrow();
      expect(marks.find((m) => m.of === husk)!.place, 'the one beside it is still told').toBeGreaterThanOrEqual(0);
      run(1.2);
      expect(marks).toHaveLength(0);
    }
    const { showNumber, run } = fight(0, 0);
    showNumber(body(), 31);
    expect(() => run(0.3), 'a window with no size').not.toThrow();
  });
  it('a great blow is told by itself, in place of what came before it', () => {
    const { showNumber, marks, run } = fight(), husk = body();
    showNumber(husk, 31); run(0.2); showNumber(husk, 180, { big: true });
    expect(amounts(marks)).toEqual([180]);
    run(0.2); showNumber(husk, 20);
    expect(amounts(marks)).toEqual([200]);
    expect(marks.at(-1)!.big).toBe(true);
  });
  it('a burn and a friend\'s blows are a small number of their own', () => {
    const { showNumber, marks, run } = fight(), husk = body();
    showNumber(husk, 31); showNumber(husk, 6, { type: 'fireball', small: true }); run(0.5); showNumber(husk, 6, { type: 'fireball', small: true });
    expect(marks.map((m) => [m.amount, m.small])).toEqual([[31, false], [12, true]]);
  });
  it('the word said of a blow stands over its number, in the player\'s language', () => {
    const { showNumber, showWord, marks, run } = fight(), husk = body();
    showWord(husk, 'counter'); showNumber(husk, 40);
    expect(marks.map((m) => [m.said, m.amount])).toEqual([['counter', 40]]);
    run(0.1);
    expect(said.join()).toContain('Counter');
    said.length = 0;
    useGameStore.setState({ locale: 'zh-CN' });
    showWord(body(1), 'perfect'); run(0.1);
    expect(said.length).toBeGreaterThan(0);
    for (const w of said) expect(w, 'English in a Chinese game').toMatch(/[\u4e00-\u9fff]/);
  });
  for (const [screen, width, height] of [['a wide screen', 1200, 700], ['a phone held upright', 390, 780], ['a phone on its side', 780, 390]] as const) {
    it(`ten at once can each be read on ${screen}: none on another, none over a name, none off the edge`, () => {
      const { showNumber, marks, run } = fight(width, height), span = width / height;
      const pack = Array.from({ length: 10 }, (_, i) => ({ isMob: true, id: i, type: 'zombie', health: 50, ...body((i % 5 - 2) * 2.1 * Math.min(1.4, span), i < 5 ? -9 : -14) }));
      for (const m of pack) ecs.add(m as unknown as Entity);
      pack.forEach((m, i) => showNumber(m, 20 + i * 37, { big: i % 4 === 1 }));
      run(0.4);
      expect(marks).toHaveLength(10);
      const over = (a: { sx: number; sy: number; w: number; h: number }, b: typeof a) => Math.max(0, Math.min(a.sx + a.w, b.sx + b.w) - Math.max(a.sx - a.w, b.sx - b.w)) * Math.max(0, Math.min(a.sy + a.h, b.sy + b.h) - Math.max(a.sy - a.h, b.sy - b.h)) / (4 * Math.min(a.w * a.h, b.w * b.h));
      let worst = 0;
      for (const a of marks) for (const b of marks) if (a !== b) worst = Math.max(worst, over(a, b));
      expect(worst, 'one number lies on another').toBeLessThan(0.3);
      const f = height / 2 / Math.tan(Math.PI / 6);
      for (const m of marks) for (const e of pack) {
        const d = -e.position.z, name = { sx: (e.position.x / d) * f, sy: ((1.4 + 0.26 - 1.2) / d) * f, w: (0.52 / d) * f, h: (0.1 / d) * f };
        expect(over(m, name), 'a number lies on a health bar').toBeLessThan(0.5);
      }
      for (const m of marks) expect(Math.abs(m.sx) + m.w).toBeLessThanOrEqual(width / 2 + 1);
    });
  }
  it('is one draw, of nothing once they are gone', () => {
    const { showNumber, drawn, run } = fight();
    for (let i = 0; i < 40; i++) showNumber(body(i - 20), 120);
    run(0.05);
    expect(drawn.mesh.geometry.drawRange.count).toBe(24 * 3 * 6); // the most at once, three figures each
    run(1.5);
    expect(drawn.mesh.visible).toBe(false);
  });
});
