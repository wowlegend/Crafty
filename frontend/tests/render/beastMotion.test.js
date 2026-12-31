// The frost bull and the stone giant a player turns into (src/render/beastMotion.ts), on the models and the moves that ship: what is seen
// lands when it is felt, and a blow thrown on the run does not stop the legs.
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { POWERS } from '../../src/arms/beastPower.ts';
import { BEAST_FORMS } from '../../src/game/beasts.ts';
import { beastPose, makeBeastPose } from '../../src/render/beastForms.ts';
import { BeastMotion } from '../../src/render/beastMotion.ts';
import { movesOf, skeleton } from './_bodies.js';

const DT = 1 / 60, START = 10_000;
describe.each([['ice', 'form-bull', 6], ['arcane', 'form-golem', 5]])('%s: %s', (el, name, run) => {
  function beast() {
    const root = skeleton(`render/models/${name}.glb`), motion = movesOf(name), moves = new BeastMotion(root, motion, el), pose = makeBeastPose();
    const deed = { speed: 0, ahead: 1, vy: 0, grounded: true, bornAt: 0, strikeAt: 0, hurtAt: 0, powerAt: 0 };
    const me = {
      root, motion, deed, body: moves.body, now: START,
      go(seconds, each) { for (let t = 0; t < seconds - 1e-6; t += DT) { me.now += DT * 1000; moves.step(deed, beastPose(el, deed, me.now, me.now, pose), DT, me.now, me.now); root.updateMatrixWorld(true); each?.(); } },
      where: (n) => root.getObjectByName(n).getWorldPosition(new Vector3()),
    };
    me.go(0.5);
    return me;
  }

  it('has a bone for every joint that moves', () => {
    const { root, motion } = beast();
    for (const j of motion.joints) expect(root.getObjectByName(j), j).toBeTruthy();
  });

  it('strikes home when the blow does its harm, with one side and then the other', () => {
    const me = beast(), thrown = new Set();
    for (let k = 0; k < 2; k++) {
      me.deed.strikeAt = me.now;
      me.go(BEAST_FORMS[el].landMs / 1000);
      const { clip, ms } = me.body;
      expect(clip?.live, `blow ${k}`).toBeTruthy();
      expect(Math.abs(ms - clip.live[0]), clip.name).toBeLessThan(45);
      thrown.add(clip.name);
      me.go(2);
      expect(me.body.clip).toBeNull();
    }
    expect(thrown.size).toBe(2);
  });

  it('strikes on the run without breaking its stride', () => {
    const me = beast();
    me.deed.speed = run;
    me.go(1);
    /** How far ahead and back a foot goes over so long. */
    const reach = (n) => { let low = Infinity, high = -Infinity; me.go(0.35, () => { const { z } = me.where(n); low = Math.min(low, z); high = Math.max(high, z); }); return high - low; };
    const free = reach('hand_L');
    me.deed.strikeAt = me.now;
    const fore = reach('hand_L');
    if (el === 'ice') expect(fore, 'it goes on four').toBeGreaterThan(free * 0.8);
    me.go(0.6);
    me.deed.strikeAt = me.now;
    const hind = reach('foot_L');
    expect(me.body.clip, 'the legs are its gait\'s').toBeNull();
    expect(me.body.worn, 'the head and arms are the blow\'s').not.toBeNull();
    expect(hind).toBeGreaterThan(0.35);
    me.go(0.6);
    expect(me.body.worn).toBeNull();
  });

  it('brings its weight down when its power breaks the ground', () => {
    const me = beast();
    me.deed.powerAt = me.now;
    me.go(POWERS[el].ms / 1000);
    const { clip, ms } = me.body;
    expect(clip?.live).toBeTruthy();
    expect(Math.abs(ms - clip.live[0]), clip.name).toBeLessThan(45);
  });

  it('is in the air while its player is, and on its feet after', () => {
    const me = beast();
    me.deed.grounded = false;
    me.go(0.7);
    expect(me.body.clip?.name).toBe('leap');
    me.deed.grounded = true;
    me.go(1.2);
    expect(me.body.clip).toBeNull();
  });

  it('steps backward when it goes backward: a foot that is down goes ahead of it', () => {
    const me = beast();
    Object.assign(me.deed, { speed: 1.2, ahead: -1 });
    me.go(1.5);
    const seen = [];
    let was = me.where('foot_L');
    me.go(2.5, () => { const is = me.where('foot_L'); seen.push([is.y, is.z - was.z]); was = is; });
    const floor = Math.min(...seen.map(([y]) => y)), down = seen.filter(([y]) => y < floor + 0.025).map(([, dz]) => dz).sort((a, b) => a - b);
    expect(down[down.length >> 1]).toBeGreaterThan(0);
  });
});
