// Voidhand's hand on a monster, and what an imbued spell brings down, through the real monsters and the real clock.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ecs, mobsQuery } from '../ecs/world.ts';
import type { Mob } from '../ecs/entity.ts';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { stepSlides } from '../game/mobSlide.ts';
import { isFrozen } from '../game/frost.ts';
import { worldNow } from '../game/worldClock.ts';
import { CATACLYSMS, resetCataclysms, startCataclysm, stepCataclysms } from './cataclysm.ts';
import { drop, gripping, release, resetGrip, seize, stepGrip } from './voidGrip.ts';
import { giveVerbs, owedVerb } from './verbGifts.ts';

let id = 0;
const camera = new THREE.PerspectiveCamera();
const stand = (x: number, z: number, more = {}) => ecs.add({ id: ++id, isMob: true, type: 'zombie', health: 500, maxHealth: 500, position: new THREE.Vector3(x, 0.5, z), ...more }) as unknown as Mob;
const run = (ms: number) => {
  for (let t = 0; t < ms; t += 16) {
    vi.advanceTimersByTime(16);
    stepGrip(0.016, camera);
    stepCataclysms(0.016);
    stepSlides(mobsQuery.entities, 0.016);
  }
};
const lost = (e: Mob) => e.maxHealth - e.health;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'Date'] });
  camera.position.set(0, 1.6, 0);
  camera.lookAt(0, 1.6, -10);
  useGameStore.setState(useGameStore.getInitialState(), true);
  useGameStore.setState({ isAlive: true, voidhandHeld: true, getMobGroundLevel: () => 0, playerRigidBodyRef: { current: { translation: () => ({ x: 0, y: 1, z: 0 }) } } } as never);
  GameMethods.damageMob = (mobId: unknown, d = 0) => { const e = mobsQuery.entities.find((m) => m.id === mobId); if (!e) return null; e.health -= d; return e; };
});
afterEach(() => {
  resetGrip();
  resetCataclysms();
  for (const e of [...mobsQuery.entities]) ecs.remove(e);
  delete GameMethods.damageMob;
  vi.useRealTimers();
});

describe("Voidhand's hand", () => {
  it('lifts the monster in view, not the one beside or behind, and brings it close', () => {
    const wanted = stand(0.5, -9);
    stand(8, -9); stand(0, 6);
    expect(seize(camera)).toBe(true);
    run(700);
    expect(wanted.gripped).toBe(true);
    expect(Math.hypot(wanted.position.x, wanted.position.z)).toBeLessThan(5);
    expect(lost(wanted)).toBe(0);
  });

  it('takes no captain, no blood lord and nothing out of reach, so the boulder comes instead', () => {
    stand(0, -6, { elite: 'captain' });
    stand(0, -7, { elite: 'bloodlord' });
    stand(0, -30);
    expect(seize(camera)).toBe(false);
    expect(release(camera)).toBe(false);
  });

  it('thrown, it goes through the others and hurts them and itself, then is let go', () => {
    const thrown = stand(0, -4), inWay = stand(0, -9), beside = stand(9, -9);
    seize(camera);
    run(500);
    release(camera);
    run(1800);
    expect(lost(inWay)).toBeGreaterThan(20);
    expect(lost(thrown)).toBeGreaterThan(20);
    expect(lost(beside)).toBe(0);
    expect(thrown.gripped).toBe(false);
    expect(thrown.position.z).toBeLessThan(-8);
  });

  it('slammed, everything near where it lands is hurt', () => {
    const e = stand(0, -4), near = stand(1.5, -5), away = stand(0, -20);
    seize(camera);
    run(500);
    release(camera, true);
    run(900);
    for (const m of [e, near]) expect(lost(m)).toBeGreaterThan(30);
    expect(lost(away)).toBe(0);
  });

  it('set down unharmed when the hold ends', () => {
    const e = stand(0, -4);
    seize(camera);
    run(300);
    drop();
    expect([e.gripped, lost(e), gripping()]).toEqual([false, 0, false]);
  });
});

describe('an imbued spell brings down', () => {
  const at = { x: 0, y: 0, z: -8 };
  it('a meteor, after a moment to see it coming', () => {
    const e = stand(1, -8), away = stand(0, -20);
    startCataclysm('burning', at);
    run(CATACLYSMS.burning.ms - 60);
    expect(lost(e)).toBe(0);
    run(120);
    expect(lost(e)).toBeGreaterThan(40);
    expect(lost(away)).toBe(0);
  });
  it('a freeze', () => {
    const e = stand(3, -8);
    startCataclysm('frozen', at);
    run(32);
    expect(isFrozen(e, worldNow())).toBe(true);
  });
  it('a storm that goes on striking', () => {
    const e = stand(3, -8);
    startCataclysm('conductive', at);
    run(700);
    const once = lost(e);
    run(1500);
    expect(once).toBeGreaterThan(0);
    expect(lost(e)).toBeGreaterThan(once);
  });
  it('a black hole that draws them in, then bursts', () => {
    const e = stand(7, -8);
    startCataclysm('resonant', at);
    run(2000);
    expect(Math.hypot(e.position.x, e.position.z + 8)).toBeLessThan(3.5);
    expect(lost(e)).toBe(0);
    run(500);
    expect(lost(e)).toBeGreaterThan(40);
  });
});

it('the binding comes at its level, and never twice', () => {
  expect(owedVerb(3, {})).toBeNull();
  expect(owedVerb(4, {})).toBe('soulbind_snare');
  expect(owedVerb(9, { soulbind_snare: 1 })).toBeNull();
});

it('a character past that level who never had it can bind as soon as their save is open', () => {
  const snare = () => useGameStore.getState().unlockedTalents.soulbind_snare ?? 0;
  useGameStore.setState({ level: 20, unlockedTalents: {}, talentPoints: 0 });
  const stop = giveVerbs();
  expect(snare(), 'the boot had loaded the save already').toBe(1);
  useGameStore.setState((s) => ({ level: 2, unlockedTalents: {}, worldLoadedAt: s.worldLoadedAt + 1 }));
  expect(snare()).toBe(0);
  useGameStore.setState((s) => ({ level: 7, unlockedTalents: {}, worldLoadedAt: s.worldLoadedAt + 1 }));
  expect(snare(), 'another world was opened').toBe(1);
  expect(useGameStore.getState().talentPoints).toBe(0);
  stop();
});
