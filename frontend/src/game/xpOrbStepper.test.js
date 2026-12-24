import { describe, it, expect } from 'vitest';
import { stepCoin, stepXPOrb, stepLootDrop, cutXPOrbs, cutLootDrops, PICKUP_LIFETIME_S, PICKUP_CULL_RANGE, MAX_XP_ORBS, MAX_LOOT_DROPS } from './xpOrbStepper.js';

const orb = (o = {}) => ({ position: { x: 0, y: 10, z: 0 }, velocity: { x: 0, y: 5, z: 0 }, age: 0, ...o });
const ctx = (over = {}) => ({ playerPos: { x: 0, y: 1, z: 0 }, groundYAt: () => null, ...over });
/** Steps it for `s` seconds at `fps`, and hands back each answer that said something with when it did. */
const run = (step, o, s, over, fps = 60) => {
  const said = [];
  for (let i = 1; i <= s * fps; i++) { const r = step(o, 1 / fps, ctx(over)); if (r.collected || r.landed) said.push([i / fps, r]); if (r.collected) break; }
  return said;
};
const away = { playerPos: { x: 40, y: 1.5, z: 0 }, groundYAt: () => 0 };

describe('a wisp of experience', () => {
  it('is in the body until its time, wherever the body has been thrown to', () => {
    const body = { x: 0, y: 1, z: 0 }, o = orb({ age: -0.3, body, rise: 0.5 });
    run(stepXPOrb, o, 0.1, away);
    Object.assign(body, { x: 3, y: 2, z: -1 });
    run(stepXPOrb, o, 0.1, away);
    expect(o.position).toEqual({ x: 3, y: 2.5, z: -1 });
  });
  it('hangs near where it came out, and waits over the ground for a player who is far', () => {
    const o = orb({ position: { x: 0, y: 1, z: 0 }, velocity: { x: 2, y: 2, z: 0 } });
    expect(run(stepXPOrb, o, 4, away)).toEqual([]);
    expect(Math.hypot(o.position.x, o.position.z)).toBeLessThan(1);
    expect(o.position.y).toBeGreaterThan(0.4);
    expect(o.position.y).toBeLessThan(0.8);
  });
  it('comes to a player 11 m off within two seconds, faster and faster, and one who runs from it', () => {
    const o = orb({ position: { x: 11, y: 1, z: 0 }, velocity: { x: 0, y: 1, z: 0 }, spin: 1.3 });
    const said = run(stepXPOrb, o, 2, { playerPos: { x: 0, y: 1.5, z: 0 } });
    expect(said).toEqual([[expect.any(Number), { collected: true }]]);
    const chased = orb({ position: { x: 5, y: 1, z: 0 } }), player = { x: 0, y: 1.5, z: 0 };
    let got = false;
    for (let i = 0; i < 180 && !got; i++) { player.x -= 9 / 60; got = stepXPOrb(chased, 1 / 60, ctx({ playerPos: player })).collected; }
    expect(got, 'a sprint outran it').toBe(true);
  });
  it('takes as long at 30 frames a second as at 120', () => {
    const when = (fps) => run(stepXPOrb, orb({ position: { x: 9, y: 1, z: 0 }, velocity: { x: 1, y: 2, z: 0 } }), 3, { playerPos: { x: 0, y: 1.5, z: 0 } }, fps)[0][0];
    expect(when(30)).toBeCloseTo(when(120), 0);
  });
});

describe('a coin and a drop', () => {
  for (const [name, step] of [['coin', stepCoin], ['drop', stepLootDrop]]) {
    it(`a ${name} goes up, comes down, strikes the ground once to the ear, and lies where it stopped`, () => {
      const o = orb({ position: { x: 0, y: 0.6, z: 0 }, velocity: { x: 1.5, y: 5, z: 0 } });
      let top = 0;
      const said = [];
      for (let i = 0; i < 180; i++) { const r = step(o, 1 / 60, ctx(away)); top = Math.max(top, o.position.y); if (r.landed) said.push(i / 60); }
      expect(top).toBeGreaterThan(1.2);
      expect(said).toHaveLength(1);
      expect(said[0]).toBeGreaterThan(0.5);
      expect(o.position.y).toBeCloseTo(0.16, 2);
      const x = o.position.x;
      run(step, o, 1, away);
      expect(o.position.x, 'it slid').toBe(x);
    });
  }
  it('thrown at a wall or a low ceiling under a hill it lies in the room, at any pace of frames, and never on the hill', () => {
    // A room 2 m to each side and 2.5 m high, whose rock ends 40 m up.
    const room = { ...away, groundYAt: (x, _z, y) => (Math.abs(x) > 2 || y > 2.5 ? 40 : 0) };
    for (const step of [stepCoin, stepLootDrop]) for (const fps of [60, 12, 4]) for (const v of [{ x: 3, y: 5, z: 0 }, { x: -3, y: 4.2, z: 0 }, { x: 0.5, y: 6.8, z: 0 }]) {
      const o = orb({ position: { x: 1.5 * Math.sign(v.x), y: 1.1, z: 0 }, velocity: { ...v } }), at = `${JSON.stringify(v)} at ${fps} frames`;
      expect(run(step, o, 4, room, fps).filter(([, r]) => r.landed), at).toHaveLength(1);
      expect(o.position.y, at).toBeCloseTo(0.16, 2);
      expect(Math.abs(o.position.x), at).toBeLessThanOrEqual(2);
    }
  });
  it('a coin comes from 9 m, and a drop from no more than 7: a thing is walked to', () => {
    const lying = () => orb({ position: { x: 9, y: 0.16, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, age: 1, landedAt: 0.5 });
    const near = { playerPos: { x: 0, y: 1.5, z: 0 }, groundYAt: () => 0 };
    expect(run(stepCoin, lying(), 2, near)[0]?.[1]).toEqual({ collected: true });
    const drop = lying();
    expect(run(stepLootDrop, drop, 2, near)).toEqual([]);
    drop.position.x = 6;
    expect(run(stepLootDrop, drop, 2, near)[0]?.[1]).toEqual({ collected: true });
  });
  it('one called in comes from wherever it lies', () => {
    const o = orb({ position: { x: 30, y: 0.16, z: 0 }, age: 1, landedAt: 0.5, called: true });
    expect(run(stepLootDrop, o, 3, { playerPos: { x: 0, y: 1.5, z: 0 } })[0]?.[1]).toEqual({ collected: true });
  });
  it('one that the player walks away from lies down again, on ground somebody dug meanwhile', () => {
    let ground = 0;
    const o = orb({ position: { x: 5, y: 0.16, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, age: 1, landedAt: 0.5 });
    run(stepLootDrop, o, 0.2, { playerPos: { x: 0, y: 1.5, z: 0 }, groundYAt: () => ground });
    ground = -1;
    run(stepLootDrop, o, 2, { ...away, groundYAt: () => ground });
    expect(o.position.y).toBeCloseTo(-0.84, 1);
  });
});

// AUDIT:leaks:stranded-pickups-never-despawn. A pickup the player does not walk to used to stay all session, costing a floor
// probe and a render callback every frame, and its XP and item waited for a walk that might never come. A pickup now has a
// lifetime and a cull range; past either, and out of reach (outside its own magnet), the step reports it collected AND
// expired, so the system banks what the player is owed without the pop and the sound of a pickup in their hands. A pickup
// inside its magnet is the player's to collect in hand, whatever its age: the magnet finishes it within the second.
describe('a pickup has a lifetime and a cull range', () => {
  const LIFE = 90, RANGE = 100; // the contract numbers (DECISIONS 2026-10-30 lane L9), not read back from the module
  const far = (o = {}) => orb({ position: { x: 40, y: 1, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, age: 1.0, landedAt: 0.5, ...o });
  const probe = () => { const calls = []; return { calls, ground: (x, z, y) => { calls.push([x, z, y]); return 0; } }; };

  it('the exports are the contract numbers', () => {
    expect(PICKUP_LIFETIME_S).toBe(LIFE);
    expect(PICKUP_CULL_RANGE).toBe(RANGE);
  });

  for (const [name, step] of [['XP orb', stepXPOrb], ['loot drop', stepLootDrop]]) {
    describe(name, () => {
      it('is still waiting for the player just before its lifetime ends', () => {
        const o = far({ age: LIFE - 1 });
        const r = step(o, 0.5, ctx({ playerPos: { x: 0, y: 1.5, z: 0 } })); // age reaches LIFE - 0.5
        expect(r.collected).toBe(false);
        expect(r.expired).toBeFalsy();
      });
      it('expires out of reach once its age reaches the lifetime: collected, flagged expired, not moved, not probed', () => {
        const o = far({ age: LIFE - 0.1 });
        const g = probe();
        const r = step(o, 0.2, ctx({ playerPos: { x: 0, y: 1.5, z: 0 }, groundYAt: g.ground }));
        expect(r).toEqual({ collected: true, expired: true });
        expect(o.position.x, 'an expiring pickup was pulled before it was banked').toBe(40);
        expect(g.calls, 'an expiring pickup paid for a floor probe it does not need').toHaveLength(0);
      });
      it('is culled beyond the range once it lies, but not at it', () => {
        const young = far({ position: { x: RANGE + 20, y: 1, z: 0 }, age: 1.0 });
        expect(step(young, 0.016, ctx({ playerPos: { x: 0, y: 1.5, z: 0 } }))).toEqual({ collected: true, expired: true });
        const edge = far({ position: { x: RANGE - 5, y: 1, z: 0 }, age: 1.0 });
        const r = step(edge, 0.016, ctx({ playerPos: { x: 0, y: 1.5, z: 0 } }));
        expect(r.collected, 'a pickup inside the cull range was culled').toBe(false);
      });
      it('a pickup in the player\'s hands at its expiry is an ordinary collect, with the pop and the sound', () => {
        const o = far({ position: { x: 0.5, y: 1, z: 0 }, age: LIFE + 1 });
        const r = step(o, 0.016, ctx({ playerPos: { x: 0, y: 1.5, z: 0 } }));
        expect(r.collected).toBe(true);
        expect(r.expired, 'an expiry swallowed an ordinary collect').toBeFalsy();
      });
      it('a pickup inside its own magnet at its expiry is pulled in, not banked: only a pickup out of reach is', () => {
        const magnet = name === 'XP orb' ? 12 : 7;
        const inside = far({ position: { x: magnet - 2, y: 1, z: 0 }, age: LIFE + 5 });
        const r = step(inside, 0.016, ctx({ playerPos: { x: 0, y: 1.5, z: 0 } }));
        expect(r.expired, 'a pickup inside its magnet was banked mid-flight, with no sound, at its expiry').toBeFalsy();
        expect(inside.position.x, 'a pickup inside its magnet was not pulled toward the player').toBeLessThan(magnet - 2);
        const outside = far({ position: { x: magnet + 2, y: 1, z: 0 }, age: LIFE + 5 });
        expect(step(outside, 0.016, ctx({ playerPos: { x: 0, y: 1.5, z: 0 } })), 'a pickup outside its magnet was not banked at its expiry').toEqual({ collected: true, expired: true });
      });
      it('never expires while it is still coming out', () => {
        const o = orb({ age: 0 });
        const r = step(o, 0.1, ctx());
        expect(r.collected).toBe(false);
        expect(r.expired).toBeFalsy();
      });
    });
  }
});

// The pool's size bound: past it the systems cut the pickups the player is least likely to be about to collect. What they cut,
// and what the cut does to each, is chosen here.
describe('the cut: the pickups to take out so that at most `max` stay', () => {
  const at = (x, age, id) => ({ id, age, position: { x, y: 1, z: 0 } });
  const player = { x: 0, y: 1.5, z: 0 };
  // `n` pickups, the i-th at x[i], aged age[i]
  const pool = (xs, ages) => xs.map((x, i) => at(x, ages[i], i));
  const fill = (n, x, age) => Array.from({ length: n }, (_, i) => at(x, age, i));

  it('the bounds are the contract numbers', () => {
    expect(MAX_XP_ORBS).toBe(64);
    expect(MAX_LOOT_DROPS).toBe(32);
  });
  for (const [name, cut, bound, magnet] of [['XP orbs', cutXPOrbs, 64, 12], ['loot drops', cutLootDrops, 32, 7]]) {
    describe(name, () => {
      it('is null while the pool is within its bound, the bound included', () => {
        expect(cut(fill(bound - 1, 30, 5), player)).toBeNull();
        expect(cut(fill(bound, 30, 5), player)).toBeNull();
        expect(cut([], player)).toBeNull();
      });
      it('takes out exactly the overflow', () => {
        const entities = fill(bound + 5, 30, 5);
        const c = cut(entities, player);
        expect(c.size).toBe(5);
        for (const e of c.keys()) expect(entities).toContain(e);
      });
      it('takes the pickups out of reach first, the oldest of them first, whatever the array order and however young', () => {
        // two out of reach (the older one listed last), the rest within the magnet and OLDER than both
        const entities = [...fill(bound - 1, magnet - 3, 80), at(40, 2, 'far-young'), at(60, 9, 'far-older')];
        const c = cut(entities, player);
        expect(c.size).toBe(1);
        expect([...c.keys()].map((e) => e.id), 'an older pickup within reach was cut before one the player is not near').toEqual(['far-older']);
        const two = cut([...fill(bound, magnet - 3, 80), at(40, 2, 'far-young'), at(60, 9, 'far-older')], player);
        expect([...two.keys()].map((e) => e.id).sort()).toEqual(['far-older', 'far-young']);
      });
      it('banks what it cuts out of reach: collected, flagged expired, nothing to play', () => {
        const entities = [...fill(bound, magnet - 3, 5), at(50, 6, 'far')];
        const step = cut(entities, player).get(entities[entities.length - 1]);
        expect(step).toEqual({ collected: true, expired: true });
      });
      it('collects in hand what it must cut within reach: the pickup the player is standing at is not banked in silence', () => {
        const entities = fill(bound + 3, magnet - 3, 5);
        const c = cut(entities, player);
        expect(c.size).toBe(3);
        for (const step of c.values()) {
          expect(step.collected).toBe(true);
          expect(step.expired, 'a pickup within reach was banked silently by the cut').toBeFalsy();
        }
      });
      it('within reach is the kind\'s own magnet: the one just inside is collected in hand, the one just outside is banked', () => {
        // everything else stands at the player's feet; the oldest sits just inside the magnet, and is the one cut
        const inside = cut([...fill(bound, 1, 5), at(magnet - 0.5, 99, 'inside')], player);
        expect([...inside.keys()].map((e) => e.id)).toEqual(['inside']);
        expect([...inside.values()][0].expired, 'a pickup inside the magnet range was banked').toBeFalsy();
        // the youngest sits just outside it, and is the one cut because it is out of reach, not because it is old
        const outside = cut([...fill(bound, 1, 50), at(magnet + 0.5, 1, 'outside')], player);
        expect([...outside.keys()].map((e) => e.id)).toEqual(['outside']);
        expect([...outside.values()][0], 'a pickup outside the magnet range was not banked').toEqual({ collected: true, expired: true });
      });
      it('leaves the pool as it found it', () => {
        const entities = fill(bound + 2, 30, 5);
        const snapshot = entities.map((e) => ({ ...e, position: { ...e.position } }));
        cut(entities, player);
        expect(entities).toEqual(snapshot);
      });
    });
  }
  it('the two kinds keep their own magnet: a pickup 9 m out is within reach for an orb and out of it for a drop', () => {
    const orbs = [...fill(MAX_XP_ORBS, 1, 5), at(9, 99, 'nine')];     // the rest at the player's feet: the one cut is 'nine'
    const drops = [...fill(MAX_LOOT_DROPS, 1, 5), at(9, 1, 'nine')];
    expect([...cutXPOrbs(orbs, player).values()][0].expired, 'an orb 9 m out is inside its 12 m magnet').toBeFalsy();
    expect([...cutLootDrops(drops, player).values()][0], 'a drop 9 m out is outside its 7 m magnet').toEqual({ collected: true, expired: true });
  });
  it('is the oldest first among pickups of the same reach', () => {
    const entities = pool([30, 30, 30, 30], [3, 50, 7, 20]);
    // padded to the real bound plus two, so exactly two are cut
    const padded = [...entities, ...fill(MAX_LOOT_DROPS - 2, 30, 1)];
    const c = cutLootDrops(padded, player);
    expect([...c.keys()].map((e) => e.age).sort((a, b) => a - b), 'the cut did not take the two oldest').toEqual([20, 50]);
  });
});
