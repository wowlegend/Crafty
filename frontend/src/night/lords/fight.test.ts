// A lord at work, through the real bodies, store and clock: what each nature does when it is struck and as it steps.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ecs, mobsQuery } from '../../ecs/world.ts';
import type { Mob } from '../../ecs/entity.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { playerBlow } from '../../combat/damage.js';
import { mobEntity } from '../../game/mobTypes.ts';
import { clearHazards, hazards } from '../../game/mobHazards.ts';
import { worldNow } from '../../game/worldClock.ts';
import { HEARTH_BRAZIER } from '../../world/homeAnchor.ts';
import { surfaceBlockUnderfoot } from '../../world/climate.ts';
import { BLOCK_ID } from '../../world/blockIds.ts';
import { buildMobPayload } from '../../game/mobStateSync.ts';
import { forgetFight, stepFight, strikes, thrown } from './fight.ts';

let id = 900;
/** So much that a light blow is nothing to its hide. */
const FULL = 100000;
const s = () => useGameStore.getState();
const at = (x: number, z: number) => useGameStore.setState({ playerPosition: { x, y: 52.5, z }, gameCamera: { position: new THREE.Vector3(x, 52.5, z), rotation: new THREE.Euler() } as never });
function lord(natures: string, x = 60, z = 0, over: Partial<Mob> = {}): Mob {
  const e = { ...mobEntity('moss_brute', ++id, new THREE.Vector3(x, 51.5, z), 0), health: FULL, maxHealth: FULL, damage: 20, isAggro: true, missionLord: natures, missionBoss: true, missionSize: 1.7, missionStandoff: 3.4,
    missionPart: 0, missionOpen: false, missionBrittle: false, missionStolen: '', missionFed: 0, missionGone: '', missionHidden: false, missionLamps: 0, missionThirst: false, missionDrinks: false, missionUp: false, missionSips: 0, missionHalves: 0, ...over } as Mob;
  return ecs.add(e) as Mob;
}
/** `ms` of the world, twenty steps a second. */
const go = (ms: number) => { for (let t = 0; t < ms; t += 50) { vi.advanceTimersByTime(50); stepFight(worldNow()); } };
const light = () => playerBlow(s()), hit = (e: Mob, k = 1, type: Parameters<typeof strikes>[2] = 'physical') => { const n = strikes(e, light() * k, type, 'player', false, worldNow()); e.health -= n; return n / light(); };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'Date'] });
  vi.advanceTimersByTime(1000);
  useGameStore.setState(useGameStore.getInitialState(), true);
  useGameStore.setState({ isAlive: true, isDay: false, hearthLit: true, hearthFlame: 1, getMobFloor: () => 51, damagePlayer: vi.fn() });
  forgetFight(); clearHazards();
  at(60, 6);
  stepFight(worldNow());
});
afterEach(() => { for (const e of [...mobsQuery.entities]) ecs.remove(e); clearHazards(); vi.useRealTimers(); });

describe('held', () => {
  it('no storm of blows, ice or holes holds a lord still for long, and its arm stays up through them; its own trick does', () => {
    const e = lord('unburnt'); go(100);
    Object.assign(e, { actPhase: 'windup', actAt: worldNow(), windupMs: 60000 });
    let free = 0, told = 0;
    for (let ms = 0; ms < 20000; ms += 50) { e.staggerUntil = worldNow() + 900; e.windupUntil = 0; go(50); if (!(e.staggerUntil > worldNow())) free += 50; if (buildMobPayload(e, { now: worldNow() }).windupUntil > worldNow()) told += 50; }
    expect(free).toBeGreaterThan(20000 * 0.55); expect(told).toBe(free);
    const stone = lord('stone'); go(7000); hit(stone, 2.5); hit(stone, 2.5); hit(stone, 2.5); go(1000);
    expect(stone.staggerUntil, 'its face is down').toBeGreaterThan(worldNow());
  });

  it.each(['mirrored', 'stone'])('a parry brings the guard of the %s down also while nothing holds it, and holds it no longer than that', (nature) => {
    const e = lord(nature), reels = () => (e.staggerUntil ?? 0) > worldNow();
    /** What a parry leaves on it (fight/theirBlows.ts). */
    const parried = () => { e.parriedAt = worldNow(); e.staggerUntil = Math.max(e.staggerUntil ?? 0, worldNow() + 1700); e.windupUntil = 0; };
    const heldFor = (ms: number) => { let n = 0; for (let t = 0; t < ms; t += 50) { go(50); if (reels()) n += 50; } return n; };
    go(100);
    for (let t = 0; t < 2000; t += 50) { e.staggerUntil = worldNow() + 300; go(50); }
    expect([e.missionOpen, reels()], 'SETUP: it was held for as long as it may be').toEqual([false, false]);
    parried(); go(50);
    expect(e.missionOpen).toBe(true);
    expect(heldFor(1700)).toBeLessThan(1600);
    parried();
    expect(heldFor(900), 'open already, it is held by a parry as by anything else').toBe(0);
  });
});

describe('struck', () => {
  it('the Stone-faced turns nearly all of it from in front, none from behind, and three great blows break its face for a while', () => {
    const e = lord('stone'); // it looks along +z, where the player is
    expect(hit(e)).toBeLessThan(0.1);
    at(60, -6);
    expect(hit(e)).toBe(1);
    at(60, 6);
    hit(e, 2.5); hit(e, 2.5); hit(e, 2.5);
    expect(e.missionOpen).toBe(true);
    expect(hit(e)).toBe(1);
    go(7000);
    expect(e.missionOpen).toBe(false);
  });

  it('the Unburnt is healed and grows by fire, and three touches of frost make it brittle and small again', () => {
    const e = lord('unburnt');
    e.health = 500;
    expect(strikes(e, 30, 'fireball', 'ally', false, worldNow())).toBe(0); // a pet's fire is only wasted
    expect(e.missionSize).toBe(1.7);
    for (let i = 0; i < 12; i++) expect(hit(e, 1.5, 'fireball')).toBe(0);
    expect(e.health).toBeGreaterThan(500);
    expect(Number(e.missionSize)).toBeGreaterThan(1.7);
    for (let i = 0; i < 3; i++) hit(e, 1, 'iceball');
    expect(e.missionBrittle).toBe(true);
    expect(e.missionSize).toBe(1.7);
    expect(hit(e)).toBe(1.5);
  });

  it('the Mirrored throws a spell back, and it finds a player who stands still; a great blow cracks it', () => {
    const e = lord('mirrored');
    expect(hit(e, 1, 'arcane')).toBe(0);
    expect(thrown).toHaveLength(1);
    go(1200);
    expect(s().damagePlayer).toHaveBeenCalledWith(expect.any(Number), 'projectile', expect.anything(), `mob:${e.id}`);
    expect(thrown).toHaveLength(0);
    hit(e, 2);
    expect(e.missionOpen).toBe(true);
    expect(hit(e, 1, 'arcane')).toBe(1.25);
  });

  it('the Thief takes what is thrown at it most and throws it back, till a great blow wins it again', () => {
    const e = lord('thieving');
    for (let i = 0; i < 4; i++) expect(hit(e, 1, 'lightning')).toBe(1);
    expect(e.missionStolen).toBe('lightning');
    expect(hit(e, 1, 'lightning')).toBe(0);
    expect(hit(e, 1, 'fireball')).toBe(1);
    go(1500);
    expect(thrown.length).toBeGreaterThan(0);
    hit(e, 2);
    expect(e.missionStolen).toBe('');
  });

  it('the Twice-born gets up once, with less, and not by the Hearth', () => {
    const e = lord('twice');
    e.health = 10;
    hit(e, 5);
    expect(e.health).toBe(1);
    expect(e.missionGone).toBe('down');
    expect(hit(e, 5)).toBe(0);
    go(2700);
    expect(e.missionGone).toBe('');
    expect(e.health).toBe(FULL * 0.45);
    e.health = 10;
    hit(e, 5);
    expect(e.health).toBeLessThan(0);
    const home = lord('twice', HEARTH_BRAZIER.x + 5, HEARTH_BRAZIER.z);
    home.health = 10;
    hit(home, 5);
    expect(home.health).toBeLessThan(0);
  });

  it('its hide breaks plate by plate however hard it is struck: half a minute of it, less where an answer has it open, and a half of one that is Many lasts half as long', () => {
    const lasts = (over: Partial<Mob> = {}, keeps: Partial<Mob> = {}) => {
      const e = lord('veiled', 60, 0, over), from = worldNow();
      while (e.health > 0 && worldNow() - from < 60000) { Object.assign(e, keeps); e.health -= strikes(e, FULL, 'physical', 'player', false, worldNow()); vi.advanceTimersByTime(100); }
      return (worldNow() - from) / 1000;
    };
    const whole = lasts(), open = lasts({}, { missionBrittle: true }), half = lasts({ missionFull: FULL * 2 });
    expect(whole).toBeGreaterThan(18); expect(whole).toBeLessThan(30);
    expect(open / whole).toBeCloseTo(0.57, 1);
    expect(half / whole).toBeCloseTo(0.5, 1);
  });

  it('a friend\'s blow was judged where it was struck: here it hurts as told, and still cracks the mirror', () => {
    const e = lord('mirrored');
    expect(strikes(e, light() * 3, 'physical', 'friend', false, worldNow())).toBe(light() * 3);
    expect(e.missionOpen).toBe(true);
  });

  it('a friend\'s great blows are great by their own strength: they bring the stone face down as the player\'s do, and their beasts\' are no lighter for it', () => {
    /** What a page that does not run `e` tells of a blow (systems/CombatSystem.tsx, net/mobSync.ts), and what it does where it is run. */
    const theirs = (e: Mob, k: number, source: 'player' | 'ally' = 'player') => {
      const how = {}, copy = { ...e, remote: true } as Mob, told = Math.round(strikes(copy, light() * k, 'physical', source, false, worldNow(), how));
      return strikes(e, told, 'physical', source === 'ally' ? 'ally' : 'friend', false, worldNow(), how, true) / (light() * k);
    };
    const e = lord('stone');
    for (let i = 0; i < 3; i++) { expect(e.missionOpen).toBe(false); expect(theirs(e, 2.5)).toBeCloseTo(0.07, 1); }
    expect(e.missionOpen).toBe(true);
    const lit = lord('tethered', 60, 0, { missionLamps: 3 });
    expect(theirs(lit, 1, 'ally')).toBeCloseTo(0.14, 1);
    // Whose sword is far below that of whoever runs it.
    const mirror = lord('mirrored');
    strikes(mirror, light() * 0.9, 'physical', 'friend', false, worldNow(), { great: true }, true);
    expect(mirror.missionOpen).toBe(true);
  });
});

describe('as it steps', () => {
  it('the Many falls into two, and each of those once more', () => {
    const e = lord('many');
    e.health = 600; go(100);
    expect(e).toMatchObject({ missionPart: 1, missionHalves: 1 });
    expect(e.health).toBe(e.maxHealth);
    expect(Number(e.missionSize)).toBeLessThan(1.7);
    e.health = e.maxHealth * 0.45; go(100);
    expect(e.missionPart).toBe(2);
    e.health = e.maxHealth * 0.1; go(100);
    expect(e.missionPart).toBe(2);
  });

  it('the Burrower dives, comes up under the player with a mark first, and knocks its head under the Hearth\'s stone', () => {
    const e = lord('digging');
    go(7100);
    expect(e).toMatchObject({ missionGone: 'dug', missionHidden: true, missionSleeps: true });
    expect(hit(e, 9)).toBe(0);
    go(2100);
    expect(hazards.some((h) => h.kind === 'slam')).toBe(true);
    go(900);
    expect(e).toMatchObject({ missionGone: '', missionHidden: false, missionBumped: false });
    expect(Math.hypot(e.position.x - 60, e.position.z - 6)).toBeLessThan(1);
    clearHazards();
    at(2, 2);
    e.position.set(9, 51.5, 7);
    for (let i = 0; i < 500 && !e.missionBumped; i++) go(50);
    expect(e.missionBumped).toBe(true);
    expect(hazards).toHaveLength(0);
    expect((e.staggerUntil ?? 0) - worldNow()).toBeGreaterThan(3000);
  });

  it('nor does it come up through the bare rock of a hill', () => {
    let x = 0, z = 0, land = surfaceBlockUnderfoot(0, 0);
    for (let r = 120; land.surfaceBlock !== BLOCK_ID.stone && r < 2000; r += 5) { x = Math.round(r * Math.cos(r)) + 0.5; z = Math.round(r * Math.sin(r)) + 0.5; land = surfaceBlockUnderfoot(x, z); }
    expect(land.surfaceBlock, 'SETUP: no hill of rock').toBe(BLOCK_ID.stone);
    useGameStore.setState({ getMobFloor: () => land.groundY });
    at(x, z);
    const e = lord('digging', x + 6, z);
    e.position.y = land.groundY + 0.5;
    for (let i = 0; i < 500 && !e.missionBumped && !hazards.length; i++) go(50);
    expect([e.missionBumped, hazards.length]).toEqual([true, 0]);
  });

  it('the Veiled is seen by what burns on it, by a light it stands beside and as it winds up', () => {
    const e = lord('veiled');
    go(600);
    expect(e.missionHidden).toBe(true);
    e.burnUntil = worldNow() + 800; go(100);
    expect(e.missionHidden).toBe(false);
    go(2500);
    expect(e.missionHidden).toBe(true);
    useGameStore.setState({ lanterns: [{ x: 62, y: 51, z: 0 }] as never }); go(100);
    expect(e.missionHidden).toBe(false);
  });

  it('the Thirsting turns its back and drinks the Hearth, growing; a great blow drives it off', () => {
    const e = lord('thirsting', HEARTH_BRAZIER.x + 3, HEARTH_BRAZIER.z);
    at(HEARTH_BRAZIER.x + 8, HEARTH_BRAZIER.z);
    go(13100);
    expect(e).toMatchObject({ missionThirst: true, isAggro: false, routed: true });
    go(5200);
    expect(e.missionSips).toBeGreaterThanOrEqual(2);
    expect(Number(e.missionSize)).toBeGreaterThan(1.7);
    hit(e, 2);
    expect(e).toMatchObject({ missionThirst: false, isAggro: true, routed: false });
  });

  it('any lord nobody is near turns to the fire in the end', () => {
    const e = lord('stone', 30, 0);
    at(400, 0);
    go(12500);
    expect(e.missionThirst).toBe(true);
    at(34, 0);
    go(100);
    expect(e.missionThirst).toBe(false);
  });
});
