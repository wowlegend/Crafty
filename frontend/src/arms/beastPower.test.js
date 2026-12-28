// Each beast's power, through the real monsters and the real clock, on a body that goes where it is pushed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ecs, mobsQuery } from '../ecs/world';
import { GameMethods } from '../GameMethods';
import { useGameStore } from '../store/useGameStore';
import { worldNow } from '../game/worldClock.js';
import { isFrozen } from '../game/frost.js';
import { stepSlides } from '../game/mobSlide.js';
import { POWER_REST_MS, POWERS, resetBeastPower, startBeastPower, stepBeastPower } from './beastPower.ts';

const camera = { getWorldDirection: (v) => v.set(0, 0, -1) };
const at = { x: 0, y: 1, z: 0 };
const v = { x: 0, y: 0, z: 0 };
let id = 0;
const stand = (x, z) => ecs.add({ id: ++id, isMob: true, type: 'zombie', health: 500, maxHealth: 500, position: new THREE.Vector3(x, 1, z) });
const hurt = () => mobsQuery.entities.filter((e) => e.health < e.maxHealth).sort((a, b) => a.id - b.id);

/** Let `form` go and play it out for `ms`. */
function play(form, ms = 1200) {
  useGameStore.setState({ beastFormActive: true, activeBeastForm: form, isAlive: true });
  const went = startBeastPower(form, 40, camera);
  for (let t = 0; t < ms; t += 16) {
    vi.advanceTimersByTime(16);
    stepBeastPower(0.016, camera);
    for (const k of ['x', 'z']) { at[k] += v[k] * 0.016; v[k] *= Math.exp(-0.016 * 8); }
    at.y = Math.max(1, at.y + v.y * 0.016); v.y = at.y > 1 ? v.y - 30 * 0.016 : 0;
    stepSlides(mobsQuery.entities, 0.016);
  }
  return went;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'Date'] });
  resetBeastPower();
  Object.assign(at, { x: 0, y: 1, z: 0 });
  Object.assign(v, { x: 0, y: 0, z: 0 });
  GameMethods.damageMob = (mobId, d) => { const e = mobsQuery.entities.find((m) => m.id === mobId); if (!e) return null; e.health -= d; return e; };
  useGameStore.setState({ bossActive: false, playerRigidBodyRef: { current: { translation: () => ({ ...at }), applyImpulse: (i) => { v.x += i.x; v.y += i.y; v.z += i.z; } } } });
});
afterEach(() => {
  for (const e of [...mobsQuery.entities]) ecs.remove(e);
  delete GameMethods.damageMob;
  useGameStore.setState({ beastFormActive: false, activeBeastForm: null, playerRigidBodyRef: null, getMobFloor: null });
  vi.useRealTimers();
});

it('the comet goes through everything in its way, striking each once', () => {
  const inWay = [stand(0, -3), stand(0.5, -6), stand(-0.5, -9)];
  stand(6, -6);
  play('fire');
  expect(-at.z).toBeGreaterThan(9);
  expect(hurt()).toEqual(inWay);
  for (const e of inWay) expect(e.maxHealth - e.health).toBe(Math.round(40 * POWERS.fire.mult));
});

it('the bull carries what it meets, and ends in ice', () => {
  const e = stand(0, -3);
  play('ice', 900);
  expect(e.health).toBeLessThan(500);
  expect(isFrozen(e, worldNow())).toBe(true);
});

it('the hawk comes down on the monster in view, and lightning finds the others', () => {
  const under = stand(0.5, -8);
  const near = stand(7, -8);
  const far = stand(0, 30);
  play('lightning');
  expect(under.health).toBeLessThan(near.health);
  expect(near.health).toBeLessThan(500);
  expect(far.health).toBe(500);
});

it('the golem draws them in and strikes them all', () => {
  const ring = [stand(8, 0), stand(-8, 0), stand(0, 8)];
  play('arcane');
  expect(hurt()).toEqual(ring);
});

describe('beside a wall', () => {
  // Four high all along the column x = 1, on flat land at 0.5.
  beforeEach(() => useGameStore.setState({ getMobFloor: (x, _z, feet) => (Math.floor(x) !== 1 ? 0.5 : feet < 4 ? Infinity : 4) }));

  it.each(['fire', 'ice', 'lightning', 'arcane'])('%s strikes who is in the open, and leaves alone who is behind it', (form) => {
    const open = stand(-1.9, -6), behind = [stand(2.3, -6), stand(2.3, -2), stand(4, -9)];
    if (form === 'arcane') open.position.set(-4, 1, 0);
    const were = behind.map((e) => e.position.toArray());
    play(form);
    expect(hurt()).toEqual([open]);
    expect(behind.map((e) => e.position.toArray()), 'none of them was moved').toEqual(were);
    expect(behind.some((e) => isFrozen(e, worldNow()))).toBe(false);
  });

  it('the hawk comes down on one it can see, not at the wall before one it cannot', () => {
    const seen = stand(-4, -8), hidden = stand(2.6, -6); // the hidden one nearer the middle of the view
    useGameStore.setState({ getMobFloor: (x, _z, feet) => (Math.floor(x) !== 1 ? 0.5 : feet < 40 ? Infinity : 40) });
    play('lightning');
    expect(Math.hypot(at.x - seen.position.x, at.z - seen.position.z)).toBeLessThan(POWERS.lightning.radius);
    expect(hidden.health).toBe(500);
  });
});

it('it rests between two, and ends with the form', () => {
  play('fire', 600);
  expect(startBeastPower('fire', 40, camera)).toBe(false);
  play('fire', POWER_REST_MS + 200);
  expect(startBeastPower('fire', 40, camera)).toBe(true);
  useGameStore.setState({ beastFormActive: false });
  const e = stand(0, at.z - 3);
  for (let i = 0; i < 40; i++) { vi.advanceTimersByTime(16); stepBeastPower(0.016, camera); }
  expect(e.health).toBe(500);
});

it.each(['fire', 'ice', 'lightning', 'arcane'])('%s strikes a mission\'s own thing once', (form) => {
  const swing = vi.fn((p) => Math.hypot(p.x, p.z + 5) < 6);
  GameMethods.mission = { swing };
  play(form);
  expect(swing.mock.results.filter((r) => r.value)).toHaveLength(1);
  delete GameMethods.mission;
});
