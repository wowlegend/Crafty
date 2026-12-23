// The player's fight as the controller and the store use it: who is struck, how often, and what a guard keeps out.
import { Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Mob } from '../../src/ecs/entity.ts';
import { ecs } from '../../src/ecs/world.ts';
import { PlayerFight } from '../../src/fight/playerFight.ts';
import type { Kit } from '../../src/fight/heroKit.ts';
import { weaponMoves, type Style } from '../../src/game/weapons.ts';
import { worldNow } from '../../src/game/worldClock.ts';
import { KITS, STYLES } from './kits.ts';

const HERE = { x: 0, y: 0, z: 0 }, NAMED: Record<Style, string> = { sword: 'Militia Sword', knives: 'Twin Knives', spear: 'Hunting Spear', axe: 'Wood Axe', great: 'Gravecleaver', hammer: "Mason's Maul" };
let mobs: Mob[] = [];
const husk = (z: number, more: Partial<Mob> = {}) => { const e = ecs.add({ isMob: true, id: 900 + mobs.length, type: 'zombie', position: new Vector3(0, 0.55, z), rotation: Math.PI, health: 100, maxHealth: 100, ...more } as Mob) as Mob; mobs.push(e); return e; };
function fighter(style: Style = 'sword') {
  const f = new PlayerFight(), struck: number[] = [];
  f.kit = { style, moves: KITS[style] } as unknown as Kit;
  f.books = { hurt: (e) => { struck.push(e.id as number); return null; }, swung: () => false };
  f.afoot(true);
  const run = (seconds: number, fps = 60) => { for (let t = 0; t < seconds; t += 1 / fps) f.step(1 / fps, HERE, 0, 0, 0, 0); };
  run(0.05);
  return { f, struck, run };
}
beforeEach(() => { mobs = []; });
afterEach(() => { for (const e of mobs) ecs.remove(e); });

describe('a full charge', () => {
  it.each(STYLES)('of the %s strikes whom it meets once, at any frame rate', (style) => {
    const e = husk(1.15), kind = weaponMoves(NAMED[style]).heavy.kind, whole = kind === 'throw' || kind === 'quake' || kind === 'skewer';
    for (const fps of [15, 30, 60, 120]) {
      const { f, struck, run } = fighter(style);
      // The weapon's own great blow lands whole by itself, as arms/strike.ts does it.
      f.books = { ...f.books!, swung: () => { if (whole) struck.push(e.id as number); return whole; } };
      f.press('heavy');
      run(2.5, fps);
      expect([fps, struck.length]).toEqual([fps, 1]);
    }
  });
});

describe('a guard', () => {
  const blow = (f: PlayerFight, source: string, key: string, from = { x: 0, y: 1, z: 2 }, damage = 6) => f.receive(damage, source, from, key, 100);
  const guarding = (since: number) => { const all = fighter(); all.f.guard(true); all.run(since); return all; };

  it('keeps most of a blow out, a monster\'s or an arrow\'s, and none of what comes from behind', () => {
    const e = husk(1.8);
    expect(blow(guarding(0.5).f, 'melee', `mob:${e.id}`)).toBeCloseTo(0.15);
    expect(blow(guarding(0.5).f, 'projectile', 'mob:7')).toBeCloseTo(0.15);
    expect(blow(guarding(0.5).f, 'projectile', 'mob:7', { x: 0, y: 1, z: -3 })).toBe(1);
  });
  it('raised as the blow comes turns it away whole, and the one who struck reels', () => {
    const e = husk(1.8);
    expect(blow(guarding(0.05).f, 'melee', `mob:${e.id}`)).toBe(0);
    expect(e.staggerUntil).toBeGreaterThan(worldNow() + 1000);
    expect(blow(guarding(0.05).f, 'projectile', 'mob:7')).toBe(0);
  });
  it('breaks under what is too great for it, and has no say in what seeps', () => {
    expect(blow(guarding(0.5).f, 'slam', 'hazard:3')).toBe(0.5);
    expect(blow(guarding(0.5).f, 'fire', 'hazard:3')).toBeNull();
  });
  it('is let go in the saddle and in the water, as a blow meant there is', () => {
    husk(1.4);
    const { f, struck, run } = guarding(0.5);
    f.press('light');
    f.afoot(false);
    expect(blow(f, 'projectile', 'mob:7')).toBeNull();
    f.afoot(true);
    run(1);
    expect([f.me.guard.up, struck.length]).toEqual([false, 0]);
  });
});

describe('a blade', () => {
  it('passes by who cannot be harmed', () => {
    husk(1.3, { type: 'villager', isNPC: true, passive: true } as Partial<Mob>);
    const { f, struck, run } = fighter();
    f.press('light');
    run(1);
    expect(struck).toEqual([]);
  });
});
