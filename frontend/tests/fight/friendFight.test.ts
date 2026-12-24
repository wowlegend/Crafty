// A friend's fight as this browser shows it: the move their record names, at the moment it names, and what their blade meets here.
import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Mob } from '../../src/ecs/entity.ts';
import { ecs } from '../../src/ecs/world.ts';
import { fightLine } from '../../src/audio/fightLine.ts';
import { FriendFight, movesFor, onFriendBlow, ownActing, showsBlow } from '../../src/fight/friendFight.ts';
import type { Kit } from '../../src/fight/heroKit.ts';
import { playerFight } from '../../src/fight/playerFight.ts';
import { Effects } from '../../src/fight/effects.ts';
import { makeFighter } from '../../src/fight/fighter.ts';
import type { Landed } from '../../src/fight/strike.ts';
import { mayLight } from '../../src/game/flashes.ts';
import type { Style } from '../../src/game/weapons.ts';
import { KITS, STYLES } from './kits.ts';

const HERE = { x: 0, y: 0, z: 0 };
const mobs: Mob[] = [], offs: (() => void)[] = [];
const husk = (z: number) => { const e = ecs.add({ isMob: true, id: 700 + mobs.length, type: 'zombie', position: new Vector3(0, 0.55, z), rotation: Math.PI, health: 100, maxHealth: 100 } as unknown as Mob); mobs.push(e); return e; };
const kitOf = (style: Style) => ({ style, moves: KITS[style] }) as unknown as Kit;
const friend = (style: Style) => { const f = new FriendFight(3); f.kit = kitOf(style); return f; };
const heard = () => { const l: Landed[] = []; offs.push(onFriendBlow((x) => { l.push(x); })); return l; };
const place = (style: Style, name: string) => movesFor(style).indexOf(name) + 1;
afterEach(() => { for (const e of mobs.splice(0)) ecs.remove(e); for (const off of offs.splice(0)) off(); playerFight.kit = null; });

describe('what crosses', () => {
  it.each(STYLES)('names every move a hero with the %s can be in', (style) => {
    for (const [name, m] of Object.entries(KITS[style])) if (m) expect([m.id, place(style, m.id.split('.')[1])]).toEqual([m.id, expect.any(Number)]), expect(place(style, m.id.split('.')[1]), name).toBeGreaterThan(0);
  });
  it('counts a move once, says how far into it they are, and counts the same move again when it comes again', () => {
    playerFight.kit = kitOf('sword');
    playerFight.afoot(true);
    const step = (n: number) => { for (let i = 0; i < n; i++) playerFight.step(1 / 60, HERE, 0, 0, 0, 0); };
    step(2);
    const was = ownActing().acts;
    playerFight.hand.press('light'); step(6);
    const one = { ...ownActing() };
    expect(one).toMatchObject({ act: place('sword', 'light1'), acts: was + 1 & 255 });
    expect(one.actMs).toBeGreaterThan(40);
    step(3);
    expect(ownActing()).toMatchObject({ act: one.act, acts: one.acts });
    step(120);
    expect(ownActing()).toMatchObject({ act: 0, actMs: 0 });
    playerFight.hand.press('light'); step(6);
    expect(ownActing()).toMatchObject({ act: one.act, acts: one.acts + 2 & 255 });
  });
});

describe('a friend', () => {
  it.each(STYLES)('with the %s is seen in the very moment of the move, and its edge meets a monster once', (style) => {
    const e = husk(style === 'knives' ? 0.75 : 1.1), f = friend(style), landed = heard(), act = place(style, 'light1'), { end, clip } = KITS[style].light1!;
    for (let ms = 0; ms < end; ms += 50) expect(f.step({ act, acts: 1, actMs: ms }, HERE, 0, true)).toMatchObject({ clip, ms, n: 1 });
    expect(landed.map((l) => [l.to.id, l.answer])).toEqual([[e.id, 'hit']]);
    expect(e.health).toBe(100); // what it costs is for their own browser to say
    expect(f.step({ act: 0, acts: 2, actMs: 0 }, HERE, 0, true)).toBeNull();
    for (let ms = 0; ms < end; ms += 50) f.step({ act, acts: 3, actMs: ms }, HERE, 0, true);
    expect(landed).toHaveLength(2);
  });
  it('is heard to land every blow while the player casts beside them, lit where there is room, and in the dark still throws sparks', () => {
    vi.useFakeTimers();
    vi.advanceTimersByTime(60_000);
    husk(1.1);
    const f = friend('sword'), lit: boolean[] = [], act = place('sword', 'light1'), { end } = KITS.sword.light1!, dark = new Effects(() => 0.5);
    offs.push(onFriendBlow((l, on) => { lit.push(on); if (!on) dark.landed(l, undefined, null); }));
    for (let n = 1; n < 9; n++) for (let ms = 0; ms < 700; ms += 50) { vi.advanceTimersByTime(50); if (ms % 350 === 0) mayLight('own'); f.step(ms < end ? { act, acts: n, actMs: ms } : { act: 0, acts: n, actMs: 0 }, HERE, 0, true); }
    vi.useRealTimers();
    expect(lit).toHaveLength(8);
    expect(new Set(lit).size, String(lit)).toBe(2);
    const { bits, flashes, lamp } = dark as unknown as { bits: unknown[]; flashes: unknown[]; lamp: { intensity: number } };
    expect([bits.length > 0, flashes.length, lamp.intensity]).toEqual([true, 0, 0]);
  });
  it('and a crowd of others do not put out the light of the player\'s own parry, or of the blow after it', () => {
    vi.useFakeTimers();
    vi.advanceTimersByTime(120_000);
    const fx = new Effects(() => 0.5), me = makeFighter('me', 0), foe = makeFighter(1, 1), at = { x: 0, y: 1, z: 0 };
    const land = (answer: Landed['answer'], by = foe, to = me) => { Object.assign(fx.lamp, { intensity: 0, heldTill: 0 }); fx.landed({ blow: { damage: 1, force: 2, poise: 0, kind: 'cut', by: by.id, to: to.id, at, dir: at, move: 'x' }, answer, by, to, hold: 0, reaction: null } as unknown as Landed); return fx.lamp.intensity; };
    for (let t = 0; t < 1500; t += 50) { vi.advanceTimersByTime(50); mayLight('theirs'); mayLight('glint'); }
    vi.advanceTimersByTime(80);
    expect(land('parried')).toBeGreaterThan(4);
    vi.advanceTimersByTime(700);
    expect(land('hit', me, foe)).toBeGreaterThan(1);
    vi.useRealTimers();
  });
  it('is heard to swing from where they stand, once a swing and whether or not it meets anybody; not from afar, nor for a cut that was over', () => {
    const air = vi.fn(), swing = (style: Style, name: string, ms0 = 0, near = true) => {
      const f = friend(style), m = KITS[style][name]!;
      air.mockClear();
      for (let ms = ms0; ms < m.end; ms += 50) f.step({ act: place(style, m.id.split('.')[1]), acts: 1, actMs: ms }, { x: 4, y: 2, z: 1 }, 0, near);
      return air.mock.calls;
    };
    fightLine.hear = { swing: air } as unknown as typeof fightLine.hear;
    try {
      expect(swing('hammer', 'light1')).toEqual([['hammer', 'heavy', [4, 3, 1]]]);
      expect(swing('sword', 'charged')).toEqual([['sword', 'charged', [4, 3, 1]]]);
      expect(swing('sword', 'light1', 450)).toEqual([]);
      expect(swing('sword', 'light1', 0, false)).toEqual([]);
      expect(swing('sword', 'parry')).toEqual([]);
    } finally { fightLine.hear = null; }
  });
  it('is never seen to go back in a move, whatever a late packet says', () => {
    const f = friend('sword'), act = place('sword', 'light1'), seen = [0, 100, 200, 170, 180, 260].map((actMs) => f.step({ act, acts: 1, actMs }, HERE, 0, true)!.ms);
    expect(seen).toEqual([0, 100, 200, 200, 200, 260]);
  });
  it('who falls, or is hidden, in the middle of a cut leaves no light hanging', () => {
    const f = friend('sword'), act = place('sword', 'light1');
    f.step({ act, acts: 1, actMs: 200 }, HERE, 0, true); f.rest();
    expect(f.f.move).not.toBeNull();
    f.rest(); // a frame in which nobody stepped it
    expect(f.f.move).toBeNull();
  });
  it('first seen after a cut has gone through does not cut again', () => {
    husk(1.1);
    const f = friend('sword'), landed = heard();
    for (const actMs of [420, 450, 500]) f.step({ act: place('sword', 'light1'), acts: 9, actMs }, HERE, 0, true);
    expect(landed).toEqual([]);
  });
  it('turning past half a turn cuts nobody behind them', () => {
    husk(1.1); // they look the other way
    const f = friend('sword'), landed = heard(), act = place('sword', 'light1');
    for (let ms = 0; ms < 700; ms += 50) f.step({ act, acts: 1, actMs: ms }, HERE, (ms / 50) % 2 ? Math.PI - 0.01 : 0.01 - Math.PI, true);
    expect(landed).toEqual([]);
  });
  it('grown as tall as a tree is seen to strike, but not with a hero\'s blade', () => {
    husk(1.1);
    const f = friend('sword'), landed = heard(), act = place('sword', 'light1');
    for (let ms = 0; ms < 500; ms += 50) { expect(f.step({ act, acts: 1, actMs: ms }, HERE, 0, true, 5)).toMatchObject({ ms }); expect(f.f.move).toBeNull(); }
    expect(landed).toEqual([]);
  });
  it('who is near shows their own blow, so the hit it does shows none', () => {
    const f = new FriendFight(8);
    expect(showsBlow(8, HERE)).toBe(false);
    f.kit = kitOf('sword');
    f.step({ act: 0, acts: 0, actMs: 0 }, HERE, 0, true);
    expect([showsBlow(8, { x: 1, y: 0, z: 1 }), showsBlow(8, { x: 9, y: 0, z: 1 }), showsBlow(undefined, HERE)]).toEqual([true, false, false]);
  });
  it('far away swings at nobody', () => {
    husk(1.1);
    const f = friend('sword'), landed = heard();
    for (let ms = 0; ms < 700; ms += 50) f.step({ act: place('sword', 'light1'), acts: 1, actMs: ms }, HERE, 0, false);
    expect(landed).toEqual([]);
  });
  it.each([['guardHit', 'guarded'], ['parry', 'parried'], ['reelF', 'hit'], ['knockF', 'broke']])('whose move is %s was %s, here too', (name, answer) => {
    const e = husk(1.4), f = friend('sword'), landed = heard();
    for (const ms of [0, 50, 100]) f.step({ act: place('sword', name), acts: 1, actMs: ms }, HERE, 0, true);
    expect(landed.map((l) => [l.answer, l.by.id, l.to])).toEqual([[answer, e.id, f.f]]);
    expect(landed[0].blow.dir.z).toBeLessThan(0); // away from who struck
  });
});
