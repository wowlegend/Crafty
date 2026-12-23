// The player's fight as the controller and the store use it: who is struck, how often, and what a guard keeps out.
import { Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Mob } from '../../src/ecs/entity.ts';
import { ecs } from '../../src/ecs/world.ts';
import { PlayerFight } from '../../src/fight/playerFight.ts';
import type { Kit } from '../../src/fight/heroKit.ts';
import { weaponMoves, type Style } from '../../src/game/weapons.ts';
import { worldNow } from '../../src/game/worldClock.ts';
import { onThud } from '../../src/fight/thuds.ts';
import { KITS, STYLES } from './kits.ts';

const HERE = { x: 0, y: 0, z: 0 }, NAMED: Record<Style, string> = { sword: 'Militia Sword', knives: 'Twin Knives', spear: 'Hunting Spear', axe: 'Wood Axe', great: 'Gravecleaver', hammer: "Mason's Maul" };
let mobs: Mob[] = [];
const husk = (z: number, more: Partial<Mob> = {}) => { const e = ecs.add({ isMob: true, id: 900 + mobs.length, type: 'zombie', position: new Vector3(0, 0.55, z), rotation: Math.PI, health: 100, maxHealth: 100, ...more } as Mob) as Mob; mobs.push(e); return e; };
function fighter(style: Style = 'sword') {
  const f = new PlayerFight(), struck: number[] = [];
  f.kit = { style, moves: KITS[style] } as unknown as Kit;
  f.books = { hurt: (e) => { struck.push(e.id as number); return null; }, swung: () => false, over: () => {} };
  f.afoot(true);
  const run = (seconds: number, fps = 60) => { for (let t = 0; t < seconds; t += 1 / fps) f.step(1 / fps, HERE, 0, 0, 0, 0); };
  run(0.05);
  return { f, struck, run };
}
beforeEach(() => { mobs = []; });
afterEach(() => { for (const e of mobs) ecs.remove(e); });

describe('a full charge', () => {
  it.each(STYLES)('of the %s strikes whom it meets once, at any frame rate, and is over after that and not before', (style) => {
    const e = husk(1.15), kind = weaponMoves(NAMED[style]).heavy.kind, whole = kind === 'throw';
    for (const fps of [5, 15, 30, 60, 120]) {
      const { f, struck, run } = fighter(style);
      // An axe is thrown, and what it meets is the flight's own (arms/armsWorld.ts).
      const metBy: number[] = [];
      let on = false;
      f.books = { ...f.books!, swung: () => { on = true; if (whole) struck.push(e.id as number); return whole; }, over: () => { if (on) metBy.push(struck.length); on = false; } };
      f.press('heavy');
      run(2.5, fps);
      expect([fps, struck.length, metBy]).toEqual([fps, 1, [1]]);
    }
  });
});

describe('what runs on past the blade', () => {
  it.each([['spear', false], ['hammer', true]] as const)('of the %s meets each of those further off once, the nearer first, and the blow is over after the last', (style, ring) => {
    const at = [1.1, 3, 4.4].map((z) => husk(z).id as number);
    for (const fps of [5, 30, 60, 120]) {
      const { f, struck, run } = fighter(style), shares: number[] = [];
      let over = 0;
      f.books = { ...f.books!, hurt: (e, share) => { struck.push(e.id as number); shares.push(share); return null; }, runs: () => ({ ring, far: 5, wide: 1.5, share: 0.5, toss: 0 }), over: () => { over = struck.length; } };
      f.press('heavy');
      run(2.5, fps);
      expect([fps, struck, over]).toEqual([fps, at, 3]);
      expect(shares[1]).toBeLessThan(shares[0]);
    }
  });
});

describe('a string', () => {
  it.each(STYLES)('of the %s goes on for a press made as the first blow lands, near or far and at any frame rate', (style) => {
    for (const fps of [5, 9, 15, 30, 60, 120]) for (const z of [0.9, 1.1]) {
      husk(z);
      const { f, struck } = fighter(style), clips: string[] = [];
      f.press('light');
      let again = false;
      for (let t = 0; t < 3; t += 1 / fps) {
        f.step(1 / fps, HERE, 0, 0, 0, 0);
        const { move } = f.me;
        if (move && move.clip !== clips.at(-1)) clips.push(move.clip);
        if (struck.length && !again) { again = true; f.press('light'); }
      }
      expect([fps, z, clips]).toEqual([fps, z, ['light1', 'light2']]);
      ecs.remove(mobs.pop()!);
    }
  });
});

describe('a great blow of a monster', () => {
  const brute = () => husk(2, { type: 'moss_brute', act: 'charge', actPhase: 'go' } as Partial<Mob>);
  it('bowls the hero over, nobody strikes them while they lie, and a roll gets them up', () => {
    const e = brute(), { f, run } = fighter();
    expect(f.receive(9, 'melee', { x: 0, y: 1, z: 2 }, `mob:${e.id}`, 100)).toBe(1);
    expect(f.me.reaction?.kind).toBe('knockdown');
    run(0.4);
    expect(f.receive(9, 'melee', { x: 0, y: 1, z: 2 }, 'mob:7', 100)).toBe(0);
    f.dodge(1, 0);
    expect(f.me.reaction).toBeNull();
  });
  it('held on a guard breaks it, and nobody falls who stood', () => {
    const e = brute(), { f, run } = fighter();
    f.guard(true); run(0.5);
    expect(f.receive(9, 'melee', { x: 0, y: 1, z: 2 }, `mob:${e.id}`, 100)).toBe(0.5);
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) { run(0.05); seen.add(f.me.move?.clip ?? ''); }
    expect(seen).toContain('guardBreak');
    expect(seen).not.toContain('rise');
  });
  it('is no more than a sting where the move is a quick one', () => {
    const e = husk(1.5, { act: 'swing' } as Partial<Mob>), { f } = fighter();
    f.receive(6, 'melee', { x: 0, y: 1, z: 1.5 }, `mob:${e.id}`, 100);
    expect(f.me.reaction?.kind).toBe('flinch');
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
  it.each([30, 60, 75, 120, 144])('goes up again after a dodge, at %i frames a second', (fps) => {
    husk(1.8);
    const { f, run } = fighter();
    f.dodge(0, -1);
    run(3, fps);
    f.guard(true);
    run(0.5, fps);
    expect(blow(f, 'projectile', 'mob:7')).toBeCloseTo(0.15);
  });
  it('gives way to a blow asked for behind it, and only a fresh press turns blows away', () => {
    const e = husk(1.4), { f, struck, run } = guarding(0.5);
    f.press('light');
    run(1.2);
    expect(struck).toEqual([e.id]);
    expect([f.me.guard.up, blow(f, 'melee', `mob:${e.id}`)]).toEqual([true, 0.15]);
  });
  it('leaves the riposte to a press, even while it is still held', () => {
    const e = husk(1.4), { f, run } = guarding(0.05);
    blow(f, 'melee', `mob:${e.id}`);
    run(0.25);
    f.press('light');
    run(0.1);
    expect(f.me.move?.id).toMatch(/riposte$/);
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
  it('is not for a neighbour while a foe is near, nor for one behind who means no harm', () => {
    husk(1.2, { type: 'villager', isNPC: true, passive: true } as Partial<Mob>);
    const foe = husk(2), { f, run } = fighter();
    f.behind = true;
    f.press('light'); run(0.05);
    expect(f.me.target?.id).toBe(foe.id);
    ecs.remove(foe); run(2);
    f.press('light'); run(0.05);
    expect(f.me.target?.id).toBe(mobs[0].id); // the player looks right at them
    mobs[0].position.set(0, 0.55, -1.5); run(2);
    f.press('light'); run(0.05);
    expect(f.me.target).toBeNull();
  });
  it('does not go through a wall', () => {
    husk(1.4);
    const { f, struck, run } = fighter();
    f.books = { ...f.books!, reaches: () => false };
    f.press('light'); run(1);
    expect([struck, f.faces(3)]).toEqual([[], false]);
  });
  it('is wanted only for a foe before the eye, on the same floor', () => {
    const e = husk(1.6), { f, run } = fighter();
    f.behind = true;
    expect(f.faces(3.4)).toBe(true);
    e.position.y = -3.5; run(0.05);
    expect(f.faces(3.4)).toBe(false);
    e.position.set(0, 0.55, -1.6); run(0.05);
    expect(f.faces(3.4)).toBe(false);
  });
});

describe('the end of a beaten foe', () => {
  const beaten = (style: Style, more: Partial<Mob> = {}) => { const e = husk(1.5, { health: 8, staggerUntil: worldNow() + 3000, ...more }), all = fighter(style); all.f.books = { ...all.f.books!, ends: (x) => x.health <= x.maxHealth * 0.4 }; return { e, ...all }; };

  it.each(STYLES)('comes from the %s, and always lands', (style) => {
    for (const z of [0.8, 1.5, 2.8]) {
      const { e, f, struck, run } = beaten(style);
      e.position.z = z; run(0.05);
      f.press('light'); run(0.05);
      expect(f.me.move?.clip).toBe('finish');
      expect(f.receive(30, 'melee', { x: 0, y: 1, z: 2 }, 'x', 100)).toBe(0);
      run(4);
      expect([z, struck.length]).toEqual([z, 1]);
      expect(f.me.move).toBeNull();
      ecs.remove(e);
    }
  });
  it('is not for a small one, nor for one with fight left', () => {
    for (const more of [{ type: 'skitterling' }, { health: 90 }]) {
      const { e, f, run } = beaten('sword', more);
      f.press('light'); run(0.05);
      expect(f.me.move?.clip).toBe('light1');
      ecs.remove(e);
    }
  });
});

describe('under a pack', () => {
  it('two bites a second leave the hero most of the time to answer', () => {
    const e = husk(1.6), { f, run } = fighter();
    let could = 0;
    for (let i = 0; i < 40; i++) {
      f.receive(6, 'melee', { x: 0, y: 1, z: 1.6 }, `mob:${e.id}`, 100);
      run(0.35);
      f.press('light'); run(0.05);
      if (f.me.move?.live.length) could++;
      run(0.1);
    }
    expect(could).toBeGreaterThan(26);
  });
});

describe('on the move', () => {
  const step = (f: PlayerFight, seconds: number, v = 0, y = 0) => { for (let t = 0; t < seconds; t += 1 / 60) f.step(1 / 60, { x: 0, y, z: 0 }, 0, 0, 0, v); };

  it('the first cut of a run is a leap ahead, and not where a foe already stands at the chest', () => {
    const { f } = fighter();
    step(f, 0.5, 13);
    f.press('light'); step(f, 0.05, 13);
    expect(f.me.move?.clip).toBe('dash');
    step(f, 2);
    husk(1.2); step(f, 0.5, 13);
    f.press('light'); step(f, 0.05, 13);
    expect(f.me.move?.clip).toBe('light1');
  });
  it.each(STYLES)('a leap\'s blow with the %s waits for the ground, and strikes there once', (style) => {
    const e = husk(1.2), { f, struck } = fighter(style), fell: number[] = [];
    const off = onThud((t) => { fell.push(t.weight); });
    f.grounded = false; step(f, 0.3, 0, 3);
    f.press('light'); step(f, 0.8, 0, 2);
    expect([f.me.move?.clip, struck.length, f.drop]).toEqual(['fall', 0, true]);
    f.grounded = true; step(f, 0.6);
    expect([struck, fell.length, f.drop]).toEqual([[e.id], 1, false]);
    off();
  });
  it('a great blow let go early is a heavy one', () => {
    husk(1.4);
    const { f, run } = fighter();
    f.mean(); f.letGo(); run(0.05);
    expect(f.me.move?.clip).toBe('heavy');
  });
});
