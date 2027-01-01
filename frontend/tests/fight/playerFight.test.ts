// The player's fight as the controller and the store use it: who is struck, how often, and what a guard keeps out.
import { begin, makeFighter } from '../../src/fight/fighter.ts';
import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mob } from '../../src/ecs/entity.ts';
import { GameMethods } from '../../src/GameMethods.ts';
import { damageBy } from '../../src/arms/bladeBooks.ts';
import { damageableInCone } from '../../src/combat/targeting.ts';
import { ecs } from '../../src/ecs/world.ts';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { PlayerFight, playerFight } from '../../src/fight/playerFight.ts';
import { onBlow } from '../../src/fight/strike.ts';
import type { Kit } from '../../src/fight/heroKit.ts';
import { lightsOf } from '../../src/fight/moves/shapes.ts';
import type { Vec3 } from '../../src/fight/types.ts';
import { deeds } from '../../src/game/playerDeeds.ts';
import { form } from '../../src/powers/form.ts';
import { weaponMoves, type Style } from '../../src/game/weapons.ts';
import { bossCombat } from '../../src/game/bossCombat.ts';
import { dragonFoe, type Great } from '../../src/fight/dragonFoe.ts';
import { stepSlides } from '../../src/game/mobSlide.ts';
import { tickWorldClock, worldNow } from '../../src/game/worldClock.ts';
import { Shake } from '../../src/fight/shake.ts';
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
  it.each(STYLES)('let go the moment the %s is ready is thrown, whatever blow it was held through', (style) => {
    const { f, run } = fighter(style);
    husk(1.5);
    for (let n = 1; n < lightsOf(style); n++) { f.hand.press('light'); do run(1 / 60); while (f.me.move && f.me.ms < f.me.move.next); }
    f.hand.press('light'); run(0.24); f.hand.charge(true); run(0.47); f.hand.charge(false); f.hand.press('heavy');
    let thrown = false;
    for (let i = 0; i < 60 && !thrown; i++) { run(1 / 60); thrown = f.me.move?.clip === 'charged'; }
    expect(thrown).toBe(true);
  });
  it.each(STYLES)('of the %s strikes whom it meets once, at any frame rate, and is over after that and not before', (style) => {
    const e = husk(1.15), kind = weaponMoves(NAMED[style]).heavy.kind, whole = kind === 'throw';
    for (const fps of [5, 15, 30, 60, 120]) {
      const { f, struck, run } = fighter(style);
      // An axe is thrown, and what it meets is the flight's own (arms/armsWorld.ts).
      const metBy: number[] = [];
      let on = false;
      f.books = { ...f.books!, swung: () => { on = true; if (whole) struck.push(e.id as number); return whole; }, over: () => { if (on) metBy.push(struck.length); on = false; } };
      f.hand.press('heavy');
      run(2.5, fps);
      expect([fps, struck.length, metBy]).toEqual([fps, 1, [1]]);
    }
  });
});

describe('a great blow that is held for', () => {
  /** Held back for `s` seconds and let go: the move it became, once it is thrown. */
  const heldFor = (style: Style, s: number) => {
    const it = fighter(style), { f, run } = it;
    f.hand.charge(true); run(s); f.hand.charge(false); f.hand.press('heavy');
    for (let i = 0; i < 30 && f.me.move?.clip !== 'charged'; i++) run(1 / 60);
    return { ...it, move: f.me.move! };
  };
  it.each(STYLES)('with the %s goes through three stages: each hurts more and reaches further, and the first is a full one for whoever cannot wait', (style) => {
    const [a, b, c] = [0.45, 1, 1.7].map((s) => heldFor(style, s).move);
    expect([a.held, b.held, c.held]).toEqual([1, 2, 3]);
    expect(a.blow.damage).toBeLessThan(b.blow.damage); expect(b.blow.damage).toBeLessThan(c.blow.damage);
    expect(a.edge[1]).toBeLessThan(b.edge[1]); expect(b.edge[1]).toBeLessThan(c.edge[1]);
  });
  it.each(STYLES)('with the %s and let go in a leap comes down with all that is in it', (style) => {
    const plunge = (s: number) => {
      const it = fighter(style), { f, run } = it;
      f.hand.charge(s > 0); run(s);
      f.grounded = false; run(0.2);
      f.hand.charge(false); f.hand.press(s ? 'heavy' : 'light'); run(0.2);
      const { move } = f.me;
      f.grounded = true; run(1);
      return { move: move!, struck: it.struck };
    };
    const e = husk(1.2), tap = plunge(0), full = plunge(1.7);
    expect([tap.move.clip, full.move.clip]).toEqual(['fall', 'fall']);
    expect(full.move.blow.damage).toBeGreaterThan(tap.move.blow.damage * 2.5);
    expect([tap.struck, full.struck].map((s) => s.filter((id) => id === e.id).length)).toEqual([1, 1]);
  });
  it('is not lost to a light blow, and is to a heavy one', () => {
    for (const [damage, holds] of [[4, true], [30, false]] as const) {
      const { f, run } = fighter(), e = husk(1.4);
      f.hand.charge(true); run(0.9);
      expect(f.theirs.receive(damage, 'melee', e.position, `mob:${e.id}`, 100)).toBe(1);
      expect(f.steadfast).toBe(holds); // what player/stride.ts asks before it lets the button's hold go
      run(0.3);
      expect([damage, f.stage > 0]).toEqual([damage, holds]);
      ecs.remove(e);
    }
  });
  it.each(['sword', 'great', 'knives'] as const)('goes on ahead of the %s and strikes whom the blade never reached, once', (style) => {
    const near = husk(1.3), far = husk(5.2);
    for (const fps of [15, 30, 60, 120]) {
      const short = heldFor(style, 0.45), long = heldFor(style, 1.7);
      short.run(2, fps); long.run(2, fps);
      expect([fps, short.struck.includes(far.id as number)]).toEqual([fps, false]);
      expect([fps, long.struck]).toEqual([fps, [near.id, far.id]]);
    }
  });
  it.each(['sword', 'great', 'knives'] as const)('of the %s takes nothing off those its blade gets to, wherever they stand and however long it was held', (style) => {
    /** What each takes, by a press held `s` seconds; `blade`: with nothing sent on ahead. */
    const takes = (at: [number, number][], s: number, behind: boolean, blade = false) => {
      const pack = at.map(([x, z]) => husk(z, { position: new Vector3(x, 0.55, z), health: 1e6, maxHealth: 1e6 })), { f, run } = fighter(style), got = at.map(() => 0);
      f.behind = behind;
      f.books = { ...f.books!, hurt: (e, share) => { got[pack.indexOf(e)] += share; return null; }, ...(blade && { runs: () => ({ ring: false, far: 0, wide: 0, share: 0, toss: 0 }) }) };
      f.hand.charge(true); run(s); f.hand.charge(false); f.hand.press('heavy'); run(2);
      for (const e of pack) ecs.remove(e);
      return got;
    };
    let met = 0;
    for (const at of [[[-1, 1.6]], [[1, 1.6]], [[0, 1.4], [-0.9, 1.5], [0.9, 1.5], [-0.5, 2.1], [0.6, 2.2]]] as [number, number][][]) for (const behind of [false, true]) for (const s of [1, 1.7]) {
      const alone = takes(at, s, behind, true), sent = takes(at, s, behind);
      met += alone.filter((v) => v > 0).length;
      sent.forEach((v, i) => { if (alone[i]) expect(v, `the one at ${at[i]} of ${at.length} after ${s} s`).toBeCloseTo(alone[i]); });
    }
    expect(met, 'SETUP: the blade meets some').toBeGreaterThan(3);
  });
});

describe('a blow slipped at the last moment', () => {
  it('holds everyone near for a breath but whoever is in the middle of a blow, which its arm comes round with', () => {
    const { f, run } = fighter(), now = worldNow();
    const slipped = husk(1.4, { staggerUntil: now + 1400 }), striking = husk(2, { windupUntil: now + 300, windupMs: 600 }), leaping = husk(2.5, { rushing: true }), idle = husk(3), afar = husk(20);
    run(0.05);
    f.theirs.slipped(slipped);
    const held = (e: Mob) => [(e.heldUntil ?? 0) > performance.now() + 250, (e.stillUntil ?? 0) > worldNow() + 250];
    expect([slipped, idle, striking, leaping, afar].map(held)).toEqual([[true, true], [true, true], [false, false], [false, false], [false, false]]);
    expect(striking.windupUntil).toBe(now + 300);
  });
  it('is shown once, by however many it was struck, and when the blow meets the roll itself', () => {
    const { f, run } = fighter(), pack = [husk(1.2), husk(1.6), husk(2)];
    let told = 0;
    const off = onBlow((l) => { if (l.answer === 'dodged') told++; }), most = () => { let fov = 0; for (let i = 0; i < 40; i++) fov = Math.max(fov, Math.abs(f.shake.step(1 / 60).fov)); return fov; };
    run(0.05);
    f.theirs.slipped(pack[0]);
    const one = most();
    run(0.05);
    for (const e of pack) f.theirs.slipped(e);
    expect(told).toBe(2);
    expect(most()).toBeCloseTo(one, 1);
    run(0.05);
    f.dodge(0, 1); run(0.15);
    expect(f.theirs.receive(8, 'melee', { x: 0, y: 1, z: 1.2 }, `mob:${pack[0].id}`, 100)).toBe(0);
    expect(told).toBe(3);
    off();
  });
});

describe('who was thrown up', () => {
  it('is heard to come down once, not again each time they step near', () => {
    let now = performance.now();
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    const { f } = fighter(), e = husk(4), falls: number[] = [], off = onThud((t) => { falls.push(t.weight); });
    const run = (seconds: number) => { for (let i = 0; i < seconds * 60; i++) { now += 1000 / 60; tickWorldClock(now); f.step(1 / 60, HERE, 0, 0, 0, 0); } };
    run(0.1);
    e.toss = { at: worldNow(), h: 0.8, ms: 500 };
    run(1);
    expect(falls).toHaveLength(1);
    e.position.z = 9; run(0.2);
    e.position.z = 6; run(0.2);
    expect(falls).toHaveLength(1);
    off(); clock.mockRestore();
  });
});

describe('the last of a fight', () => {
  it('is told of once, when three have fallen and nobody who means harm is left near', () => {
    const { f, run } = fighter('hammer'), told: number[] = [];
    const all = [1.0, 1.2, 1.4, 1.6].map((z) => husk(z));
    f.ours.ends = () => told.push(all.filter((e) => e.health > 0).length);
    f.books = { ...f.books!, hurt: (e) => { e.health = 0; return 'killed'; } };
    for (let i = 0; i < 12 && all.some((e) => e.health > 0); i++) { f.hand.press('light'); run(0.8); }
    expect(told).toEqual([0]);
  });
  it('is not told while the dragon, who called them, is still in it', () => {
    const was = { active: bossCombat.active, health: bossCombat.health }, { f, run } = fighter('hammer');
    let told = 0;
    Object.assign(bossCombat, { active: true, health: 500 });
    f.foes.greats.push(dragonFoe);
    const all = [1.0, 1.2, 1.4].map((z) => husk(z));
    f.ours.ends = () => { told++; };
    f.books = { ...f.books!, hurt: (e) => { e.health = 0; return 'killed'; } };
    for (let i = 0; i < 12 && all.some((e) => e.health > 0); i++) { f.hand.press('light'); run(0.8); }
    Object.assign(bossCombat, was);
    expect([all.filter((e) => e.health > 0).length, told]).toEqual([0, 0]);
  });
});

it('the blade meets the dragon and does nothing to it where a wall stands between, asked from the soles to where the edge met it', () => {
  let open = false;
  const asked: number[] = [], bites: number[] = [];
  const f = makeFighter('dragon', 2, { x: 0, y: 0, z: 1.6 });
  const great = { f, bend: { strike() {} }, fights: true, heldUntil: 0, stands: () => true, hurt: (share: number) => { bites.push(share); return null; }, parried() {}, answersFor: () => null } as unknown as Great;
  for (open of [false, true]) {
    const { f: hero, run } = fighter('sword');
    hero.foes.greats.push(great);
    hero.books = { ...hero.books!, reachesGreat: (from, met) => { asked.push(Math.hypot(met.x - f.x, met.z - f.z)); expect(Math.hypot(from.x, from.y, from.z)).toBeLessThan(0.3); return open; } };
    hero.hand.press('light'); run(1);
    expect(asked.length, 'SETUP: the blade never met it').toBeGreaterThan(0);
    expect(bites.length > 0).toBe(open);
  }
  expect(Math.max(...asked)).toBeLessThan(1);
});

describe('what runs on past the blade', () => {
  it.each([['spear', false], ['hammer', true]] as const)('of the %s meets each of those further off once, the nearer first, and the blow is over after the last', (style, ring) => {
    const at = [1.1, 3, 9.5].map((z) => husk(z).id as number);
    for (const fps of [5, 30, 60, 120]) {
      const { f, struck, run } = fighter(style), shares: number[] = [];
      let over = 0;
      f.books = { ...f.books!, hurt: (e, share) => { struck.push(e.id as number); shares.push(share); return null; }, runs: () => ({ ring, far: 10, wide: 1.5, share: 0.5, toss: 0 }), over: () => { over = struck.length; } };
      f.hand.press('heavy');
      run(2.5, fps);
      expect([fps, struck, over]).toEqual([fps, at, 3]);
      expect(shares[1]).toBeLessThan(shares[0]);
    }
  });
  it.each(['spear', 'hammer'] as const)('of the %s goes with its own blow, and not with the roll that broke it off', (style) => {
    const { f, run } = fighter(style), ran: string[] = [];
    let live = false;
    f.books = { ...f.books!, swung: () => { live = true; return false; }, runs: (m) => { ran.push(m.clip); return null; } };
    f.hand.press('heavy');
    while (!live) run(1 / 240, 240);
    f.dodge(0, -1);
    run(2);
    expect(ran).toEqual([]);
  });
  it('nobody in the middle of a pack is struck by both', () => {
    for (let i = 0; i < 6; i++) husk(0.8 + i * 0.3).position.x = Math.sin(i * 2.4) * 1.6;
    for (const fps of [15, 30, 60, 120]) {
      const { f, struck, run } = fighter('hammer');
      f.books = { ...f.books!, runs: () => ({ ring: true, far: 5, wide: 0, share: 0.5, toss: 0 }) };
      f.hand.press('heavy');
      run(2.5, fps);
      expect([fps, struck.length]).toEqual([fps, new Set(struck).size]);
    }
  });
});

it('a friend is told of the blows that go, each by its place in the string, and not of the clicks', () => {
  const { f, run } = fighter(), told: [number, boolean][] = [];
  let had = deeds.swings;
  const look = () => { if (deeds.swings !== had) { had = deeds.swings; told.push([deeds.step, deeds.heavy]); } };
  for (let i = 0; i < 100; i++) { if (i % 6 === 0) f.hand.press('light'); run(1 / 60); look(); }
  expect(told.slice(0, 4)).toEqual([[1, false], [2, false], [3, false], [1, false]]);
  run(2); look(); told.length = 0;
  f.hand.press('heavy'); run(0.1); look();
  expect(told.map(([, heavy]) => heavy)).toEqual([true]);
});

describe('a press made as a blow lands', () => {
  it.each(STYLES)('is the next cut of the string with the %s, however slow the machine and however long the blow holds', (style) => {
    for (const fps of [1, 2, 5, 12, 30, 60, 120]) {
      const e = husk(1.15, { health: 1e6, maxHealth: 1e6 }), { f, struck, run } = fighter(style), seen: string[] = [];
      const landed = (n: number) => { for (let i = 0; i < 6 * fps + 12 && struck.length < n; i++) { run(0.5 / fps, fps); const c = f.me.move?.clip; if (c && c !== seen.at(-1)) seen.push(c); } };
      f.hand.press('light'); landed(1);
      f.hand.press('light'); landed(2);
      expect([fps, seen.at(-1)]).toEqual([fps, 'light2']);
      ecs.remove(e);
    }
  });
});

describe('a great blow of a monster', () => {
  const brute = () => husk(2, { type: 'moss_brute', act: 'charge', actPhase: 'go' } as Partial<Mob>);
  it('bowls the hero over, nobody strikes them while they lie, and a roll gets them up', () => {
    const e = brute(), { f, run } = fighter();
    expect(f.theirs.receive(9, 'melee', { x: 0, y: 1, z: 2 }, `mob:${e.id}`, 100)).toBe(1);
    expect(f.me.reaction?.kind).toBe('knockdown');
    run(0.4);
    expect(f.theirs.receive(9, 'melee', { x: 0, y: 1, z: 2 }, 'mob:7', 100)).toBe(0);
    f.dodge(1, 0);
    expect(f.me.reaction).toBeNull();
  });
  it('from one in plate stops the hero in their tracks, whatever is in the plate', () => {
    const feels = (more: object) => { const e = husk(1.5, more as Partial<Mob>), { f } = fighter(); f.theirs.receive(9, 'melee', { x: 0, y: 1, z: 2 }, `mob:${e.id}`, 100); ecs.remove(e); return f.me.reaction?.kind; };
    const plated = feels({ type: 'zombie', act: 'slam', trait: 'plate' });
    expect(feels({ type: 'emberhusk', act: 'swing', trait: 'plate' })).toBe(plated);
    expect(feels({ type: 'emberhusk', act: 'swing' })).not.toBe(plated);
  });
  it('moves no giant and no dragon', () => {
    for (const as of [{ tall: 5.6 }, { dragon: 1 }]) {
      Object.assign(form, as);
      const e = brute(), { f } = fighter();
      expect(f.theirs.receive(9, 'melee', { x: 0, y: 1, z: 2 }, `mob:${e.id}`, 100), 'it hurts all the same').toBe(1);
      expect(f.me.reaction?.kind ?? 'flinch').toBe('flinch');
      Object.assign(form, { tall: 1, dragon: 0 });
    }
  });
  it('held on a guard breaks it, and nobody falls who stood', () => {
    const e = brute(), { f, run } = fighter();
    f.guard(true); run(0.5);
    expect(f.theirs.receive(9, 'melee', { x: 0, y: 1, z: 2 }, `mob:${e.id}`, 100)).toBe(0.5);
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) { run(0.05); seen.add(f.me.move?.clip ?? ''); }
    expect(seen).toContain('guardBreak');
    expect(seen).not.toContain('rise');
  });
  it('is no more than a sting where the move is a quick one', () => {
    const e = husk(1.5, { act: 'swing' } as Partial<Mob>), { f } = fighter();
    f.theirs.receive(6, 'melee', { x: 0, y: 1, z: 1.5 }, `mob:${e.id}`, 100);
    expect(f.me.reaction?.kind).toBe('flinch');
  });
});

describe('a guard', () => {
  const blow = (f: PlayerFight, source: string, key: string, from = { x: 0, y: 1, z: 2 }, damage = 6) => f.theirs.receive(damage, source, from, key, 100);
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
    expect(e.parriedAt, 'a lord asks what made it reel (night/lords/fight.ts)').toBe(worldNow());
    expect(blow(guarding(0.05).f, 'projectile', 'mob:7')).toBe(0);
  });
  it('pressed in the very frame a blow lands turns it away', () => {
    const e = husk(1.8), { f } = fighter();
    f.guard(true);
    expect(blow(f, 'melee', `mob:${e.id}`)).toBe(0);
  });
  it('turns to whoever strikes next, seen from behind the hero', () => {
    husk(1.2);
    const e = husk(-2, { windupUntil: worldNow() + 400 }), { f, run } = fighter();
    f.behind = true;
    f.guard(true);
    run(0.5);
    expect(blow(f, 'melee', `mob:${e.id}`, { x: 0, y: 1, z: -2 })).toBeCloseTo(0.15);
  });
  it('is wanted against who shoots from afar as against who is near, and seen from behind turns to them', () => {
    const { f, run } = fighter(), wants = () => { run(0.05); return f.foes.threatens(); }, archer = husk(0, { type: 'skeleton', position: new Vector3(10, 0.55, 0) });
    expect(wants(), 'it has not seen the hero').toBe(false);
    archer.isAggro = true;
    expect(wants()).toBe(true);
    f.behind = true;
    archer.lastAttackTime = worldNow(); // the arrow is on its way
    f.guard(true);
    run(0.5);
    expect(blow(f, 'projectile', 'mob:7', { x: 10, y: 1, z: 0 })).toBeCloseTo(0.15);
    f.guard(false);
    f.books = { ...f.books!, sees: () => false };
    expect(wants(), 'a wall is between them').toBe(false);
    archer.type = 'zombie';
    expect(wants(), 'it has nothing to throw').toBe(false);
  });
  it('never turns a stamp that shakes the island, however well timed', () => {
    expect(blow(guarding(0.05).f, 'Isleback', 'Isleback', undefined, 30)).toBe(0.5);
  });
  it('that turned one blow away still stands for the next, and may be raised anew for it', () => {
    const a = husk(1.8), b = husk(1.8);
    a.position.x = -0.5; b.position.x = 0.5;
    const held = guarding(0.05);
    expect(blow(held.f, 'melee', `mob:${a.id}`)).toBe(0);
    held.run(0.45);
    expect(blow(held.f, 'melee', `mob:${b.id}`)).toBeCloseTo(0.15);
    const again = guarding(0.05);
    blow(again.f, 'melee', `mob:${a.id}`);
    again.run(0.2); again.f.guard(false); again.run(0.05); again.f.guard(true); again.run(0.05);
    expect(blow(again.f, 'melee', `mob:${b.id}`)).toBe(0);
  });
  it('breaks under what is too great for it, and has no say in what seeps', () => {
    expect(blow(guarding(0.5).f, 'slam', 'hazard:3')).toBe(0.5);
    expect(blow(guarding(0.5).f, 'fire', 'hazard:3')).toBeNull();
    const { f } = guarding(0.05); // the dragon's breath burns on for a second and more: no blade turns that away
    expect([blow(f, 'Shadow Dragon Fire', 'Shadow Dragon Fire'), f.me.guard.up, f.me.reaction]).toEqual([null, true, null]);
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
    f.hand.press('light');
    run(1.2);
    expect(struck).toEqual([e.id]);
    expect([f.me.guard.up, blow(f, 'melee', `mob:${e.id}`)]).toEqual([true, 0.15]);
  });
  it('leaves the riposte to a press, even while it is still held', () => {
    const e = husk(1.4), { f, run } = guarding(0.05);
    blow(f, 'melee', `mob:${e.id}`);
    run(0.25);
    f.hand.press('light');
    run(0.1);
    expect(f.me.move?.id).toMatch(/riposte$/);
  });
  it('is down in the saddle, in the water and in the air a blow threw the hero into, and up again after while its button is held', () => {
    husk(1.4);
    const { f, struck, run } = guarding(0.05);
    f.hand.press('light'); f.hand.mean();
    f.afoot(false);
    expect([blow(f, 'projectile', 'mob:7'), f.wears]).toEqual([null, null]);
    f.afoot(true); f.hand.letGo();
    run(1 / 60);
    expect(blow(f, 'projectile', 'mob:7'), 'and it turns nothing away: it is no fresh one').toBeCloseTo(0.15);
    run(1);
    expect([f.me.guard.up, struck.length], 'nor is a blow meant there thrown here').toEqual([true, 0]);
    f.afoot(false); f.guard(false); f.afoot(true);
    run(0.1);
    expect(f.me.guard.up).toBe(false);
  });
});

describe('a blade', () => {
  it.each(STYLES)('of the %s reaches down to a small one with every blow of its string', (style) => {
    for (const z of [1, 1.4, 1.8]) {
      const e = husk(z, { type: 'skitterling' }), { f, struck } = fighter(style), at = { ...HERE }, landed: number[] = [];
      for (let n = 0; n < lightsOf(style); n++) {
        const had = struck.length;
        f.hand.press('light');
        do { const o = f.step(1 / 60, at, 0, 0, 0, 0); at.x += o.x; at.z += o.z; } while (f.me.move);
        landed.push(struck.length - had);
      }
      expect([z, ...landed]).toEqual([z, ...landed.map(() => 1)]);
      ecs.remove(e);
    }
  });
  it('passes by who cannot be harmed', () => {
    husk(1.3, { type: 'villager', isNPC: true, passive: true } as Partial<Mob>);
    const { f, struck, run } = fighter();
    f.hand.press('light');
    run(1);
    expect(struck).toEqual([]);
  });
  it('is not for a neighbour while a foe is near, nor for one behind who means no harm', () => {
    husk(1.2, { type: 'villager', isNPC: true, passive: true } as Partial<Mob>);
    const foe = husk(2), { f, run } = fighter();
    f.behind = true;
    f.hand.press('light'); run(0.05);
    expect(f.me.target?.id).toBe(foe.id);
    ecs.remove(foe); run(2);
    f.hand.press('light'); run(0.05);
    expect(f.me.target?.id).toBe(mobs[0].id); // the player looks right at them
    mobs[0].position.set(0, 0.55, -1.5); run(2);
    f.hand.press('light'); run(0.05);
    expect(f.me.target).toBeNull();
  });
  it('goes past an ox that stands on its way to a foe, and is for the ox where nobody else is', () => {
    const ox = husk(1.2, { type: 'cow', passive: true }), foe = husk(2.2);
    ox.position.x = 0.4;
    const { f, struck, run } = fighter();
    f.hand.press('light'); run(1);
    expect(struck).toEqual([foe.id]);
    ecs.remove(foe); ox.position.x = 0; run(1);
    f.hand.press('light'); run(1);
    expect(struck).toEqual([foe.id, ox.id]);
  });
  it('does not go through a wall, nor turn to who stands behind it', () => {
    const out = husk(-1.4), { f, struck, run } = fighter();
    f.books = { ...f.books!, reaches: (e) => e !== out };
    f.behind = true;
    f.hand.press('light'); run(0.05);
    expect(f.me.target).toBeNull();
    out.position.z = 1.4; run(1);
    f.hand.press('light'); run(1);
    expect([struck, f.foes.faces(3)]).toEqual([[], false]);
    const by = husk(2.2); run(0.05);
    f.hand.press('light'); run(0.05);
    expect(f.me.target?.id).toBe(by.id);
  });
  it('is told once a swing what of the world its blade met, and goes on', () => {
    const { f, run } = fighter(), met: string[] = [];
    f.edge.feel = (e) => (e[5] > e[2] ? { at: { x: e[3], y: e[4], z: e[5] }, out: { x: 0, y: 0, z: -1 }, of: 'stone' } : null);
    f.edge.grazed = (s, m) => { met.push(`${s.of} ${m.id}`); };
    f.hand.press('light'); run(0.6); f.hand.press('light'); run(1);
    begin(f.me, f.kit!.moves.dodgeF ?? f.kit!.moves.parry!, null); run(0.6); // what has no edge meets nothing
    expect(met).toEqual(['stone sword.light1', 'stone sword.light2']);
    expect(f.me.move).toBeNull();
  });
  it('comes back off a crust: no hold, no push, the swing goes back the way it came, and it is told as what it is', () => {
    const e = husk(1.4, { crusted: true }), { f, run } = fighter('hammer'), told: string[] = [];
    let met = 0;
    f.books = damageBy({ current: null }, () => 0);
    GameMethods.damageMob = () => null; // as the game answers for a keeper in its crust
    const off = onBlow((l) => { told.push(l.answer); met = f.me.ms; expect(l.hold).toBeLessThan(100); });
    f.hand.press('light');
    for (let i = 0; i < 60 && !met; i++) run(1 / 60);
    run(0.2);
    expect(f.me.ms).toBeLessThan(met - 40);
    run(0.8);
    expect(f.me.move).toBeNull();
    off(); delete GameMethods.damageMob;
    expect([told, e.slide]).toEqual([['immune'], undefined]);
  });
  it('a cut asked for as the blade meets a crust comes once it has sprung back', () => {
    husk(1.4, { crusted: true });
    const { f, run } = fighter(), told: string[] = [];
    f.books = damageBy({ current: null }, () => 0);
    GameMethods.damageMob = () => null;
    const off = onBlow((l) => { told.push(`${l.blow.move} ${l.answer}`); });
    f.hand.press('light'); run(1 / 60);
    while (f.me.ms < f.me.move!.live[0][0] - 40) run(1 / 60);
    f.hand.press('light'); run(1);
    off(); delete GameMethods.damageMob;
    expect(told).toEqual(['sword.light1 immune', 'sword.light2 immune']);
  });
  it('is not for one in the cave below or behind the wall, and nor are the hero\'s eyes, until there is a way to them', () => {
    const e = husk(2.4), { f, run } = fighter();
    let wall = true;
    f.behind = true;
    f.books = { ...f.books!, reaches: () => !wall };
    ecs.remove(e); run(0.05); ecs.add(e); run(1);
    f.hand.press('light'); run(0.05);
    expect([f.foes.target, f.foes.focus(), f.me.target]).toEqual([null, null, null]);
    run(1.5); wall = false; run(0.3);
    expect(f.foes.focus()?.id).toBe(e.id);
    wall = true; run(0.4); // a trunk between them for a moment
    expect(f.foes.focus()?.id).toBe(e.id);
    run(1);
    expect(f.foes.focus()).toBeNull();
  });
  it('is wanted only for a foe before the eye, on the same floor', () => {
    const e = husk(1.6), { f, run } = fighter();
    f.behind = true;
    expect(f.foes.faces(3.4)).toBe(true);
    e.position.y = -3.5; run(0.05);
    expect(f.foes.faces(3.4)).toBe(false);
    e.position.set(0, 0.55, -1.6); run(0.05);
    expect(f.foes.faces(3.4)).toBe(false);
  });
});

describe('a press is a blow, and not a dig', () => {
  const at = (z: number, y = 0.55, more: Partial<Mob> = {}, books: object = {}, pitch = -0.3, yaw = 0, floor = false) => {
    for (const m of mobs.splice(0)) ecs.remove(m);
    const e = husk(z, more), { f } = fighter();
    e.position.y = y; f.books = { ...f.books!, ...books };
    f.behind = true;
    f.step(1 / 60, HERE, yaw, pitch, 0, 0);
    return f.foes.fights(floor);
  };
  it('with a monster a few steps off, though no blade gets there: on flat ground, or down a hole that hides its feet', () => {
    expect(at(1.6)).toBe(true);
    expect(at(4.2)).toBe(true);
    expect(at(3.4, -1.5, {}, { reaches: () => false, sees: () => true })).toBe(true);
    expect(at(2.4, 0.05, {}, { reaches: () => false, sees: () => true }, -0.3, 1.2)).toBe(true); // over the shoulder, at one beside the hero's feet
  });
  it('at a small animal before the hero that is not quite in the middle of the view, and the blow is for it', () => {
    const sheep = { passive: true, type: 'sheep' };
    expect(at(2, 0.55, sheep, {}, -0.3, 0.7, true)).toBe(true);
    expect(at(2, 0.55, sheep, {}, -1.1, 0, true), 'at their own feet').toBe(false);
    expect(at(2, 0.55, { ...sheep, isNPC: true }, {}, -0.3, 0, true), 'a neighbour').toBe(false);
  });
  it('and for a moment after the last one fell', () => {
    const e = husk(1.6), { f, run } = fighter();
    expect(f.foes.fights()).toBe(true);
    e.health = 0; run(0.6);
    expect(f.foes.fights()).toBe(true);
    run(1.2);
    expect(f.foes.fights()).toBe(false);
  });
  it('but digs with nobody about, behind the player, behind a wall, or at their own feet', () => {
    expect(at(9)).toBe(false);
    expect(at(-4)).toBe(false);
    expect(at(4.2, 0.55, { passive: true, type: 'sheep' }, {}, -0.3, 0, true)).toBe(false);
    expect(at(2, 0.55, { passive: true, type: 'sheep' }), 'a wall beside a sheep').toBe(false);
    expect(at(4.2, 0.55, {}, { reaches: () => false, sees: () => false })).toBe(false);
    expect(at(4.2, 0.55, {}, {}, -1.2)).toBe(false);
    // Round the corner of a house from the hero: the wall between may be dug, the floor before their feet is a slip.
    const hidden = { reaches: () => false, sees: () => false };
    expect([at(2, 0.55, {}, hidden, -0.3, 0, true), at(2, 0.55, {}, hidden), at(6, 0.55, {}, hidden, -0.3, 0, true)]).toEqual([true, false, false]);
  });
});

describe('with the game\'s own books', () => {
  const was = useGameStore.getState(), ahead = new PerspectiveCamera();
  ahead.rotation.y = Math.PI; ahead.updateMatrixWorld(); // the view goes along +z
  afterEach(() => { useGameStore.setState(was, true); playerFight.behind = false; delete GameMethods.damageMob; delete GameMethods.mission; });
  /** The game's own fighter and books, the hero running along yaw `goes` while the view looks along +z. */
  const blow = (style: Style, act: 'light' | 'heavy', goes: number | null, weapon = NAMED[style]) => {
    const f = playerFight, struck: number[] = [], bolts: number[] = [], v = goes === null ? [0, 0] as const : [Math.sin(goes) * 6, Math.cos(goes) * 6] as const;
    GameMethods.damageMob = (id, _n, kind) => { (kind === 'lightning' ? bolts : struck).push(id as number); return mobs.find((e) => e.id === id); };
    useGameStore.setState({ gameCamera: ahead, equipment: { ...was.equipment, weapon } } as never);
    f.kit = { style, moves: KITS[style] } as unknown as Kit;
    f.books = damageBy({ current: { translation: () => ({ x: 0, y: 0.95, z: 0 }) } } as never, (_way, reach) => reach);
    f.afoot(false); f.afoot(true); f.behind = true;
    const run = (s: number) => { for (let t = 0; t < s; t += 1 / 60) f.step(1 / 60, HERE, 0, 0, v[0], v[1]); };
    run(0.05); f.hand.press(act); run(1.5);
    return { struck, bolts };
  };

  it('Stormcaller\'s lightning leaps on once a blow, however many the blade goes through', () => {
    for (const a of [-0.9, -0.45, 0, 0.45, 0.9]) husk(0).position.set(Math.sin(a) * 1.7, 0.55, Math.cos(a) * 1.7);
    const { struck, bolts } = blow(weaponMoves('Stormcaller').style, 'heavy', null, 'Stormcaller');
    expect(new Set(struck).size, 'SETUP: it met one').toBeGreaterThan(1);
    expect(bolts).toHaveLength(4);
  });
  it('seen from behind, the spear\'s great thrust and the hammer\'s ring go at whom the hero turned to', () => {
    for (const style of ['spear', 'hammer'] as const) for (const off of [0, 60, 110, 180]) {
      const a = (off * Math.PI) / 180, e = husk(0);
      e.position.set(Math.sin(a) * 2.4, 0.55, Math.cos(a) * 2.4);
      expect([style, off, blow(style, 'heavy', null).struck]).toEqual([style, off, [e.id]]);
      ecs.remove(e);
    }
  });
  it.each(['light', 'heavy'] as const)('a gust throws whom the blade meets once it has met them, and everyone else as it is let go: the %s blow', (act) => {
    const f = playerFight, dt = 1 / 60, hits: string[] = [], last = act === 'heavy' ? 'charged' : `light${lightsOf('knives')}`;
    for (const z of [0.9, 1.6, 2.4]) {
      const near = husk(z, { health: 1e6, maxHealth: 1e6 }), far = husk(6, { health: 1e6, maxHealth: 1e6 }), at = { ...HERE };
      let struck = 0, stood = 0, live = NaN, went = NaN;
      GameMethods.checkMobsInMeleeCone = (p, d, r, a) => damageableInCone(mobs, p, d, r, a, null);
      GameMethods.damageMob = (id) => { if (id === near.id && f.me.move?.clip === last) { struck++; stood = near.position.z; } return near; };
      useGameStore.setState({ gameCamera: ahead, equipment: { ...was.equipment, weapon: 'Galewing Knives' } } as never);
      f.kit = { style: 'knives', moves: KITS.knives } as unknown as Kit;
      f.books = damageBy({ current: { translation: () => ({ x: at.x, y: 0.95, z: at.z }) } } as never, (_way, reach) => reach);
      f.afoot(false); f.afoot(true); f.behind = true;
      for (let i = 0, n = 0; i < 260; i++) {
        const m = f.me.move;
        if (i === 5 || act === 'light' && n < lightsOf('knives') && m?.clip === `light${n}` && f.me.ms >= m.live[m.live.length - 1][1]) { f.hand.press(act); n++; }
        const o = f.step(dt, at, 0, 0, 0, 0); at.x += o.x; at.z += o.z;
        if (f.me.move?.clip === last && f.me.ms + dt * 1400 >= f.me.move.live[0][0]) live ||= i;
        if (far.slide) went ||= i;
        near.heldUntil = 0; stepSlides(mobs, dt);
      }
      hits.push(`${z}: ${struck}`);
      expect(near.position.z - stood, 'it is thrown all the way').toBeGreaterThan(2);
      expect(went - live).toBeLessThan(2);
      for (const e of [near, far]) ecs.remove(e);
      mobs = [];
    }
    delete GameMethods.checkMobsInMeleeCone;
    expect(hits).toEqual(['0.9: 1', '1.6: 1', '2.4: 1']);
  });
  it('seen from behind, a mission is told which way the hero has turned', () => {
    const tried: number[][] = [];
    GameMethods.mission = { pale: { struck: () => null }, swing: (_at: Vec3, dir: Vec3, _heavy: boolean, _to: unknown, turned: Vec3) => { tried.push([dir.z, turned.x].map(Math.round)); return true; } } as never;
    blow('sword', 'light', Math.PI / 2);
    expect(tried).toEqual([[1, 1]]);
  });
});

describe('the end of a beaten foe', () => {
  const beaten = (style: Style, more: Partial<Mob> = {}) => { const e = husk(1.5, { health: 8, staggerUntil: worldNow() + 3000, ...more }), all = fighter(style); all.f.books = { ...all.f.books!, ends: (x) => x.health <= x.maxHealth * 0.4 }; return { e, ...all }; };

  it.each(STYLES)('comes from the %s, and always lands', (style) => {
    for (const z of [0.8, 1.5, 2.8]) {
      const { e, f, struck, run } = beaten(style);
      e.position.z = z; run(0.05);
      f.hand.press('light'); run(0.05);
      expect(f.me.move?.clip).toBe('finish');
      expect(f.theirs.receive(30, 'melee', { x: 0, y: 1, z: 2 }, 'x', 100)).toBe(0);
      run(4);
      expect([z, struck.length]).toEqual([z, 1]);
      expect(f.me.move).toBeNull();
      ecs.remove(e);
    }
  });
  it('is not for a small one, nor for one with fight left', () => {
    for (const more of [{ type: 'skitterling' }, { health: 90 }]) {
      const { e, f, run } = beaten('sword', more);
      f.hand.press('light'); run(0.05);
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
      f.theirs.receive(6, 'melee', { x: 0, y: 1, z: 1.6 }, `mob:${e.id}`, 100);
      run(0.35);
      f.hand.press('light'); run(0.05);
      if (f.me.move?.live.length) could++;
      run(0.1);
    }
    expect(could).toBeGreaterThan(26);
  });
});

describe('on the move', () => {
  it('seen from behind, a run to the side or toward the picture is a run too', () => {
    const { f } = fighter();
    for (const [behind, clip] of [[true, 'dash'], [false, 'light1']] as const) {
      f.behind = behind;
      for (let i = 0; i < 40; i++) f.step(1 / 60, HERE, 0, 0, 9, -9);
      f.hand.press('light');
      f.step(1 / 60, HERE, 0, 0, 9, -9);
      expect(f.me.move?.clip).toBe(clip);
      for (let i = 0; i < 120; i++) f.step(1 / 60, HERE, 0, 0, 0, 0);
    }
  });
  const step = (f: PlayerFight, seconds: number, v = 0, y = 0) => { for (let t = 0; t < seconds; t += 1 / 60) { f.step(1 / 60, { x: 0, y, z: 0 }, 0, 0, 0, v); stepSlides(mobs, 1 / 60); } };

  it('the first cut of a run is a leap ahead, and not where a foe already stands at the chest', () => {
    const { f } = fighter();
    step(f, 0.5, 13);
    f.hand.press('light'); step(f, 0.05, 13);
    expect(f.me.move?.clip).toBe('dash');
    step(f, 2);
    husk(1.2); step(f, 0.5, 13);
    f.hand.press('light'); step(f, 0.05, 13);
    expect(f.me.move?.clip).toBe('light1');
  });
  it.each(STYLES)('a leap\'s blow with the %s waits for the ground, and strikes there once, before the ground throws them back', (style) => {
    for (const z of [0.9, 1.3]) {
      const e = husk(z), { f, struck } = fighter(style), fell: number[] = [];
      const off = onThud((t) => { fell.push(t.weight); });
      f.grounded = false; step(f, 0.3, 0, 3);
      f.hand.press('light'); step(f, 0.8, 0, 2);
      expect([f.me.move?.clip, struck.length, f.drop]).toEqual(['fall', 0, true]);
      f.grounded = true; step(f, 0.6);
      expect([z, struck, fell.length, f.drop]).toEqual([z, [e.id], 1, false]);
      off(); ecs.remove(e); mobs = [];
    }
  });
  it('a great blow let go early is a heavy one', () => {
    husk(1.4);
    const { f, run } = fighter();
    f.hand.mean(); f.hand.letGo(); run(0.05);
    expect(f.me.move?.clip).toBe('heavy');
  });
});

it('a blade that grazes a wall throws the view less than the same one in a monster', () => {
  const most = (force: number) => { const s = new Shake(); s.land({ x: 1, y: 0, z: 0 }, force); let far = 0; for (let i = 0; i < 30; i++) far = Math.max(far, Math.abs(s.step(1 / 60).yaw)); return far; };
  for (const force of [1, 2, 3]) expect(most(force * 0.55), `${force}`).toBeLessThan(most(force)); // fight/edge.ts
});
