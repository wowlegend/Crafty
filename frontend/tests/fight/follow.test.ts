// @vitest-environment jsdom
import RAPIER from '@dimforge/rapier3d-compat';
import { PerspectiveCamera } from 'three';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Mob } from '../../src/ecs/entity.ts';
import { ecs } from '../../src/ecs/world.ts';
import { Follow } from '../../src/fight/follow.ts';
import type { Kit } from '../../src/fight/heroKit.ts';
import { playerFight } from '../../src/fight/playerFight.ts';
import { watch } from '../../src/fight/watch.ts';
import { clearPlayerPoint, setPlayerPoint } from '../../src/game/playerPoint.ts';
import { setPadHeld } from '../../src/input/pad.ts';
import { makeSelf, type Frame } from '../../src/player/self.ts';
import { stepFight } from '../../src/player/stride.ts';

const run = (f: Follow, view: { x: number; y: number }, foe: { x: number; z: number } | null, thumb: boolean, seconds: number, fps = 60, hand = 0) => {
  for (let t = 0; t < seconds; t += 1 / fps) { view.y += hand / fps; view.y += f.step(view, foe, thumb, 1 / fps); }
  return view.y;
};

describe('the view in a fight', () => {
  it('turns after a foe who has gone round the hero, and stops with them in the picture', () => {
    for (const fps of [20, 60, 120]) {
      const y = run(new Follow(), { x: 0, y: 0 }, { x: -3, z: 0 }, true, 2.5, fps); // a quarter turn to the left
      expect([fps, y > 1.2 && y < Math.PI / 2]).toEqual([fps, true]);
    }
  });
  it('takes the short way round', () => { expect(run(new Follow(), { x: 0, y: 3 }, { x: 0.4, z: 3 }, true, 2)).toBeGreaterThan(2.99); });
  it('never pulls against the hand that looks', () => {
    const free = run(new Follow(), { x: 0, y: 0 }, null, true, 1, 60, -1), pulled = run(new Follow(), { x: 0, y: 0 }, { x: -3, z: 0 }, true, 1, 60, -1);
    expect(pulled).toBeCloseTo(free);
  });
  it('leaves a foe ahead where they are, and does little under a mouse', () => {
    expect(run(new Follow(), { x: 0, y: 0 }, { x: 0.4, z: -3 }, true, 2)).toBe(0);
    expect(run(new Follow(), { x: 0, y: 0 }, { x: -3, z: 0 }, false, 1)).toBeLessThan(0.35);
  });
  it('lets whoever runs from a foe at their back run on', () => {
    const f = new Follow(), view = { x: 0, y: 0 };
    for (let i = 0; i < 90; i++) view.y += f.step(view, { x: 0.5, z: 3 }, true, 1 / 60, true);
    expect(view.y).toBe(0);
  });
});

describe('the great one and whom else they fight', () => {
  const look = (f: Follow, view: { x: number; y: number }, foe: { x: number; z: number }, s: number, great: string | null, hand = 0) => { for (let t = 0; t < s; t += 1 / 60) { view.y += hand / 60; view.y += f.step(view, foe, true, 1 / 60, false, great); } return view.y; };
  it('a husk that falls before them does not bring back the lord they had turned from', () => {
    const f = new Follow(), view = { x: 0, y: Math.PI }, lord = { x: 0, z: 30 };
    look(f, view, lord, 0.5, 'lord'); look(f, view, lord, 1, 'lord', -Math.PI);
    look(f, view, { x: 0.2, z: -2.5 }, 3, null);
    const y = view.y;
    expect(look(f, view, lord, 2, 'lord')).toBe(y);
  });
  it('one great one in the picture is no wish to see another behind them', () => {
    const f = new Follow(), view = { x: 0, y: 0 };
    look(f, view, { x: 0, z: -20 }, 1, 'one');
    expect(look(f, view, { x: 0, z: 19 }, 2, 'other')).toBe(0);
  });
  it('the lord they were looking at when a husk came is found again after it', () => {
    const f = new Follow(), view = { x: 0, y: 0 };
    look(f, view, { x: 0, z: -20 }, 1, 'lord'); look(f, view, { x: -3, z: 0.5 }, 2, null);
    expect(view.y).toBeGreaterThan(1);
    expect(Math.abs(look(f, view, { x: 0, z: -20 }, 2, 'lord'))).toBeLessThan(0.4);
  });
});

// The player's own frame of the fight, on a street with a lord of the night in it, walking the way they look as stride.ts has it.
describe('with a thumb or a stick, and a great one about', () => {
  let lord: Mob;
  beforeAll(() => RAPIER.init());
  afterEach(() => { ecs.remove(lord); setPadHeld(null); clearPlayerPoint(); playerFight.kit = null; playerFight.foes.clear(); });
  /** The lord stands `aside` to the left of the way the hero looks, `far` off. `play` says each frame whether they push the stick ahead, and turns the view by hand. */
  const street = (aside: number, far: number) => {
    lord = ecs.add({ isMob: true, id: 901, type: 'zombie', health: 500, maxHealth: 500, missionLord: 'digging', isAggro: true, position: { x: -Math.sin(aside) * far, y: 1, z: -Math.cos(aside) * far } } as unknown as Mob) as Mob;
    setPadHeld('xbox');
    playerFight.kit = { style: 'sword', moves: {} } as unknown as Kit;
    const camera = new PerspectiveCamera(), p = makeSelf(RAPIER, new RAPIER.World({ x: 0, y: 0, z: 0 }), camera), at = { x: 0, y: 1, z: 0 }, view = camera.rotation;
    const off = () => { const a = Math.atan2(at.x - lord.position.x, at.z - lord.position.z) - view.y; return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); };
    const run = (s: number, ahead: boolean, hand = 0, asBeast = false) => {
      for (let t = 0; t < s; t += 1 / 60) {
        view.y += hand / 60;
        setPlayerPoint(at); camera.position.set(at.x, at.y + 0.7, at.z);
        const f = { at, dt: 1 / 60, bodyDt: 1 / 60, live: true, asBeast, input: { moveF: ahead, moveB: false }, body: { collider: () => null }, vx: ahead ? -Math.sin(view.y) * 6 : 0, vz: ahead ? -Math.cos(view.y) * 6 : 0, trip: null, grounded: true } as unknown as Frame;
        stepFight(p, f);
        at.x += f.vx / 60; at.z += f.vz / 60;
      }
    };
    return { run, off, view, far: () => Math.hypot(at.x - lord.position.x, at.z - lord.position.z) };
  };

  it('whoever turns their back on it and runs gets away', () => {
    const { run, far } = street(0, 14);
    run(0.5, false); run(1, false, Math.PI); run(3, true);
    expect(far()).toBeGreaterThan(30);
  });
  it('whoever runs past it goes on past it', () => {
    const { run, view } = street(0.4, 10);
    run(4, true);
    expect(view.y).toBe(0);
  });
  it('an aim at somebody else stays where the hand left it', () => {
    const { run, view } = street(0, 20);
    run(0.5, false); run(1, false, -1);
    const y = view.y;
    run(2, false);
    expect(view.y).toBe(y);
  });
  it('one that goes round behind them is found again, also by whoever had to look for it first', () => {
    const { run, off } = street(2, 12);
    run(2, false);
    expect(off()).toBeCloseTo(2);
    run(1, false, 2);
    for (const [x, z] of [[12, 0], [0, 12]]) {
      Object.assign(lord.position, { x, z });
      run(2.5, false);
      expect(off()).toBeLessThan(0.3);
    }
  });
  it('the key that keeps the eyes on it does so for the beast as well', () => {
    const { run, off } = street(2, 12);
    watch.toggle(true);
    run(2, false, 0, true);
    watch.toggle(true);
    expect(off()).toBeLessThan(0.1);
  });
});
