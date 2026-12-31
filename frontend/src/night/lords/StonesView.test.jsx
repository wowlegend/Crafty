// @vitest-environment jsdom
// The stone of a lord that fell comes up before the player's eyes: a pause and a phone that is put away wait for it, and leave none half in the ground.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// tests/gates/_r3f.jsx says why the ESM build.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('../../../tests/gates/_r3f.jsx');
const { useGameStore } = await import('../../store/useGameStore.jsx');
const { setActive } = await import('../../input/inputState.ts');
const { playNow, tickWorldClock } = await import('../../game/worldClock.ts');
const { moment } = await import('./run.ts');
const { Stones } = await import('./StonesView.tsx');

let now = 100_000, view;
beforeEach(async () => {
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  useGameStore.setState({ gameStarted: true, isAlive: true, worldWaking: false, lords: { coming: null, marks: [{ name: [1, 2], natures: ['stone'], night: 1, beat: 0 }], tally: {} } });
  setActive(true);
  tickWorldClock(now);
  view = await mountR3F(<Stones />);
  await view.step();
  Object.assign(moment, { end: 'won', endAt: playNow() });
});
afterEach(async () => { await view.unmount(); setActive(false); Object.assign(moment, { end: '', endAt: -Infinity }); vi.restoreAllMocks(); });

const m = new THREE.Matrix4();
const top = () => { view.three().scene.getObjectByName('lord-stones').getMatrixAt(0, m); return m.elements[13]; };
const after = async (ms) => { now += ms; tickWorldClock(now); await view.step(); return top(); };

it('waits under a pause, and goes on coming up when play does', async () => {
  const under = await after(10), half = await after(4000);
  expect(half).toBeGreaterThan(under + 0.2);
  setActive(false);
  await after(10);
  expect(await after(60_000)).toBeCloseTo(half, 1);
  setActive(true);
  await after(10);
  expect(await after(3000) - under).toBeCloseTo(1.1);
});

it('stands whole though the page drew nothing while it came up', async () => {
  const under = await after(3100);
  expect(await after(600_000) - under).toBeGreaterThan(0.9);
});
