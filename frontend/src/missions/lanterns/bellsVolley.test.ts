import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import type { Mob } from '../../ecs/entity.ts';
import { GameMethods } from '../../GameMethods.ts';
import { clearHazards, hazards, stepHazards } from '../../game/mobHazards.ts';
import { bellAt, BELLS, bellsTold } from './bells.ts';
import { edgeOf, groundAt } from './shape.ts';
import { TRIALS, type Going, type IsleWorld } from './trials.ts';
import { VOLLEY, volleyTold } from './volley.ts';

let t = 0, bolts: { at: { x: number; z: number }; then?: (() => void) | undefined; due: number }[] = [], up: Mob[] = [];
const hero = { x: 0, h: 1.6, z: 12, self: true, id: 7 }, friend = { x: 3, h: 1.6, z: 12, self: false, id: 8 };
let who = [hero];
const world = (trial: 'bells' | 'volley') => ({
  isle: { land: 'meadow', trial, prize: 'coins', seed: 5 }, at: 1, legs: 0, many: 1, now: () => t, getState: () => ({ maxHealth: 200, triggerHitstop() {} }), players: () => who, health: () => 200,
  spot: (p: { x: number; z: number }, h = 0) => ({ x: p.x, y: h, z: p.z }), local: (p: { x: number; y: number; z: number }) => ({ x: p.x, h: p.y, z: p.z }), up: () => up, sound() {}, send: () => null, sky() {}, remove: (e: Mob) => { up = up.filter((o) => o !== e); },
  bolt: (at: { x: number; z: number }, then?: () => void) => { bolts.push({ at, then, due: t + 1150 }); },
}) as unknown as IsleWorld;
/** `ms` of it, a frame at a time; `each` is done before every one. */
const runs = (going: Going, ms: number, each?: () => void) => { for (let k = 0; k < ms; k += 16) { t += 16; each?.(); for (const b of bolts.filter((o) => o.due <= t)) { bolts = bolts.filter((o) => o !== b); b.then?.(); } going.frame?.(0.016); if (going.tick()) return true; } return false; };
const AHEAD = { x: 0, h: 0, z: -1 };
beforeEach(() => { t = 1000; bolts = []; up = []; who = [hero]; Object.assign(hero, { x: 0, z: 12 }); clearHazards(); GameMethods.damageMob = vi.fn() as never; });

describe('the storm bells', () => {
  it('are rung by the lightning alone, by whoever waits beside them, and all four of them end it', () => {
    const g = TRIALS.bells(world('bells'));
    runs(g, 12000); expect(g.view().n, 'lightning in the middle of the island rings none').toBe(BELLS.many);
    for (let i = 0; i < BELLS.many; i++) { const b = bellAt(i); Object.assign(hero, { x: b.x + 1.8, z: b.z }); expect(runs(g, 6500)).toBe(i === BELLS.many - 1); expect(g.view().n).toBe(BELLS.many - 1 - i); }
  });
  it('stand where a player can walk to and off again', () => { for (let i = 0; i < BELLS.many; i++) { const b = bellAt(i); expect(Math.hypot(b.x, b.z) + BELLS.near).toBeLessThan(15); } });
  it('ring on a friend\'s page as the leader says', () => {
    const says = [0, 0, 0], g = bellsTold(world('bells'), () => says);
    expect(g.bells!().some((b) => b.rung)).toBe(false);
    says.splice(0, 3, 4, 2, 1); g.frame!(0.016); expect(g.bells!().map((b) => b.rung)).toEqual([false, false, true, false]); expect(g.bells!()[2]!.at).toBe(t);
  });
});

describe('the stone king', () => {
  /** A player with a good eye: strikes as the star is there. */
  const strikes = (g: Going, near = 3) => () => { const s = g.king!().star; if (s && !s.goes && s.grows === undefined && Math.hypot(s.x - hero.x, s.z - hero.z) < near) g.struck!(hero, { x: s.x - hero.x, h: 0, z: s.z - hero.z }); };
  it('is broken by his own star, sent back once, then twice, then three times', () => {
    const g = TRIALS.volley(world('volley')); let blows = 0;
    const was = g.struck!; g.struck = (a, b) => { const did = was(a, b); if (did) blows += 1; return did; };
    expect(runs(g, 60000, strikes(g))).toBe(true); expect(blows).toBe(VOLLEY.rounds.reduce((a, b) => a + b, 0)); expect(hazards).toHaveLength(0);
  });
  it('burns whoever does not strike it, wherever they run, and is never won or lost by that', () => {
    const g = TRIALS.volley(world('volley'));
    expect(runs(g, 9000, () => { hero.x = Math.sin(t / 400) * 6; })).toBe(false); expect(hazards.length).toBeGreaterThan(1); expect(g.view().share).toBe(0);
    expect(hazards.every((h) => h.damage === Math.round(200 * VOLLEY.hurts))).toBe(true);
  });
  it('burns whoever stands at the very brim too, from the side of the brim, so that it throws them inward', () => {
    const isle = { seed: 5 }, floorAt = (x: number, z: number) => groundAt(isle, x, z) ?? -60;
    for (const [a, in2] of [[0, 0.1], [1.9, 0.5], [3.4, 4]] as const) {
      const r = edgeOf(isle, a) - in2, hurt = vi.fn(), none = () => {};
      Object.assign(hero, { x: Math.sin(a) * r, z: Math.cos(a) * r });
      const g = TRIALS.volley(world('volley'));
      for (let n = 0; !hazards.length && n < 1000; n++) runs(g, 16);
      expect(Math.hypot(hazards[0]!.x, hazards[0]!.z)).toBeGreaterThan(r);
      stepHazards(16, { feet: { x: hero.x, y: floorAt(hero.x, hero.z), z: hero.z }, now: t, mob: () => null, floorAt, blocked: null }, { hurt, struck: none, landed: none, ended: none });
      expect(hurt, `${in2} m from the brim`).toHaveBeenCalledTimes(1);
    }
  });
  it('is met by a swing a moment too soon, and not by one at the air behind', () => {
    const early = TRIALS.volley(world('volley')); let done = false;
    runs(early, 5000, () => { const s = early.king!().star; if (!done && s && !s.goes && s.grows === undefined && Math.hypot(s.x - hero.x, s.z - hero.z) < VOLLEY.near + 1.2) { done = true; expect(early.struck!(hero, AHEAD)).toBe(false); } });
    expect(early.king!().broken).toBe(1);
    const away = TRIALS.volley(world('volley'));
    runs(away, 5000, () => { away.struck!(hero, { x: 0, h: 0, z: 1 }); }); expect(away.king!().broken).toBe(0);
  });
  it('asks a blow less of whoever has missed it twice, and is not beaten by hammering at the key', () => {
    const g = TRIALS.volley(world('volley')); let blows = 0, let2 = 0;
    const was = g.struck!; g.struck = (a, b) => { const did = was(a, b); if (did) blows += 1; return did; };
    // Each round of more than one blow is let go twice: three, two, one.
    let broken = 0, missed = 0;
    expect(runs(g, 90000, () => { const k = g.king!(); if (k.broken !== broken) { broken = k.broken; missed = 0; } if (hazards.length > let2) { let2 = hazards.length; missed += 1; } if (broken && missed < 2) return; strikes(g)(); })).toBe(true);
    expect(blows).toBe(1 + 1 + 2);
    clearHazards();
    const keyed = TRIALS.volley(world('volley'));
    runs(keyed, 12000, () => { keyed.used!(hero); }); expect(keyed.king!().broken, 'a key that is never let go').toBeLessThan(2); expect(hazards.length).toBeGreaterThan(0);
  });
  it('flies through whoever stands between', () => {
    const g = TRIALS.volley(world('volley')); up = [{ id: 3, maxHealth: 100, position: new Vector3(0, 1, 2) } as unknown as Mob];
    runs(g, 6000, () => { const k = g.king!(); if (up[0] && k.star) up[0].position.set(k.star.x, 1, k.star.z); strikes(g)(); });
    expect(GameMethods.damageMob).toHaveBeenCalled();
  });
  it('comes to each player in turn, and a friend strikes it from their own page', () => {
    who = [hero, friend];
    const lead = TRIALS.volley(world('volley')); let told: readonly number[] = [];
    const sent: number[] = [], page = volleyTold({ ...world('volley'), players: () => [{ ...hero, self: false }, { ...friend, self: true }] } as unknown as IsleWorld, () => told, (n) => { sent.push(n); lead.ring!(n); });
    const seen = new Set<number>();
    runs(lead, 40000, () => {
      told = lead.more!(); page.frame!(0.016); seen.add(told[2]!);
      strikes(lead)();
      const s = page.king!().star; if (s && !s.goes && s.grows === undefined && Math.hypot(s.x - friend.x, s.z - friend.z) < 3 && Math.hypot(s.x - hero.x, s.z - hero.z) > 3) page.struck!(friend, { x: s.x - friend.x, h: 0, z: s.z - friend.z });
    });
    expect(lead.king!().broken).toBe(3); expect(sent.length).toBeGreaterThan(0); expect([...seen]).toEqual(expect.arrayContaining([7, 8]));
  });
});
