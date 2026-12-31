// A monster with recorded moves, driven by the stamps the fight writes: its blow lands when the game says so, and it gives the
// way it was struck. It reads the packs that ship, on the models that ship.
import { readdirSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { makeRecorded, sideOf, stepRecorded } from '../../src/render/recorded.ts';
import { movesOf, skeleton } from './_bodies.js';
import { WARDEN } from '../../src/missions/bell/warden.ts';

// A settler never strikes: folk.test.js has theirs.
const BODIES = readdirSync(new URL('../../src/motion/packs/', import.meta.url)).filter((f) => /^(mob|pet|boss|creature)/.test(f) && !/settler/.test(f)).map((f) => f.slice(0, -4));
const DT = 1 / 60;

describe.each(BODIES)('%s', (name) => {
  const motion = movesOf(name);
  const stand = () => { const root = skeleton(`render/models/${name}.glb`); return { root, me: makeRecorded(root, motion) }; };
  const mob = (more = {}) => ({ rotation: 0, windupUntil: 0, lastHit: 0, hitDirection: new Vector3(), ...more });

  it('has a bone for every joint that moves, and no pose that is not a turn', () => {
    const { root } = stand();
    for (const j of motion.joints) expect(root.getObjectByName(j), j).toBeTruthy();
    for (const c of motion.clips.values()) for (let i = 0; i < c.turns.length; i += 4) expect(Math.abs(Math.hypot(c.turns[i], c.turns[i + 1], c.turns[i + 2], c.turns[i + 3]) - 1)).toBeLessThan(2e-3);
  });

  it('brings every blow down as its windup runs out, however long the game gives it', () => {
    for (const windup of [380, 600, 900]) {
      const { me } = stand(), e = mob();
      let now = 1000;
      for (let k = 0; k < me.blows.length * 2; k++) {
        const until = e.windupUntil = now + windup;
        for (; now < until; now += DT * 1000) stepRecorded(me, e, DT, 0, now, now);
        e.windupUntil = 0;
        e.lastAttackTime = now;
        const { clip, ms } = me.body;
        expect(clip?.live, `blow ${k}`).toBeTruthy();
        expect(Math.abs(ms - clip.live[0]), `${clip.name} after ${windup} ms`).toBeLessThan(40);
        for (const end = now + 2200; now < end; now += DT * 1000) stepRecorded(me, e, DT, 0, now, now);
        expect(me.body.clip).toBeNull();
      }
    }
  });

  it('strikes for the player it is bound to, whose squad gives no windup', () => {
    const { me } = stand(), e = mob({ isAlly: true, lastAttackTime: 400 });
    stepRecorded(me, e, DT, 0, 1000, 1000);
    expect(me.body.clip, 'a blow from before it was bound').toBeNull();
    for (let k = 0, now = 2000; k < me.blows.length; k++, now += 1500) {
      e.lastAttackTime = now;
      for (let t = 0; t < 100; t += DT * 1000) stepRecorded(me, e, DT, 0, now + t, now + t);
      expect(me.body.ms, `blow ${k} never came down`).toBeGreaterThan(me.body.clip?.live?.[0] ?? Infinity);
      for (let t = 100; t < 1500; t += DT * 1000) stepRecorded(me, e, DT, 0, now + t, now + t);
    }
  });

  it('throws the blow its mind chose by that name, and is not carried twice in a rush', () => {
    for (const act of ['slam', 'lunge', 'rush', 'shoot', 'lob', 'maul'].filter((a) => motion.clips.has(a))) {
      const { root, me } = stand(), e = mob({ act, windupUntil: 1500 });
      for (let now = 1000; now < 1800; now += DT * 1000) { e.rushing = now >= 1500; stepRecorded(me, e, DT, 0, now, now); }
      expect(me.body.clip?.name).toBe(act);
      expect(Math.abs(root.position.z)).toBeLessThan(0.9);
    }
  });

  it('lets its arm down when the blow is called off, and never swings while it reels', () => {
    const { me } = stand(), e = mob({ windupUntil: 1380 });
    stepRecorded(me, e, DT, 0, 1000, 1000);
    expect(me.body.clip?.live).toBeTruthy();
    e.windupUntil = 0;
    stepRecorded(me, e, DT, 0, 1100, 1100);
    expect(me.body.clip).toBeNull();
    Object.assign(e, { windupUntil: 1700, staggerUntil: 1900 });
    stepRecorded(me, e, DT, 0, 1200, 1200);
    expect(me.body.clip?.name).toMatch(/^stagger/);
  });

  it('gives the way it was struck, whichever way it faces', () => {
    for (const turn of [0, 1.2, -2.5]) {
      const { root, me } = stand(), head = root.getObjectByName('head'), was = new Vector3(), is = new Vector3();
      const e = mob({ rotation: turn });
      stepRecorded(me, e, DT, 0, 1000, 1000);
      root.updateMatrixWorld(true);
      head.getWorldPosition(was);
      e.lastHit = 1016;
      e.hitDirection.set(-Math.sin(turn), 0, -Math.cos(turn)); // struck from ahead: it goes back
      for (let k = 1; k <= 5; k++) stepRecorded(me, e, DT, 0, 1000 + k * 16.7, 1000 + k * 16.7);
      root.updateMatrixWorld(true);
      head.getWorldPosition(is);
      expect(is.z).toBeLessThan(was.z - 0.02);
    }
  });

  it('falls once, and stays down', () => {
    const { root, me } = stand(), e = mob({ dyingUntil: 3000 }), hipsY = () => { root.updateMatrixWorld(true); return root.getObjectByName('hips').getWorldPosition(new Vector3()).y; };
    stepRecorded(me, mob(), DT, 0, 1000, 1000);
    const stood = hipsY();
    for (let k = 0; k < 120; k++) expect(stepRecorded(me, e, DT, 0, 1400 + k * 16.7, 1400)).toBe(true);
    expect(hipsY()).toBeLessThan(stood * 0.5); // on its back, a brute's chest is a hill of its own
  });
});

// Left alone (game/wildLife.ts): the cattle, the creatures that have recorded moves, and the pup.
describe.each(BODIES.filter((b) => /^creature|^pet|ox$|boar$|husk$|picker$|brute$|duskhound$/.test(b)))('%s, left alone', (name) => {
  const at = () => { const root = skeleton(`render/models/${name}.glb`); return { root, me: makeRecorded(root, movesOf(name)) }; };
  const run = (me, mind, s, now = 1000) => { const seen = []; for (let k = 0; k < s * 60; k++) { stepRecorded(me, mind, DT, 0, now, now); const c = me.body.clip?.name ?? null; if (seen.at(-1) !== c) seen.push(c); } return seen; };
  const height = (root, joint) => { root.updateMatrixWorld(true); return root.getObjectByName(joint).getWorldPosition(new Vector3()).y; };

  it('lies down, sleeps with its head above the ground, and gets up again', () => {
    const { root, me } = at(), mind = { does: null };
    run(me, mind, 0.2);
    const stood = height(root, 'hips'), ground = height(root, 'root');
    mind.does = 'sleep';
    expect(run(me, mind, 9)).toEqual(['lieDown', 'sleep']);
    expect(height(root, 'hips') - ground).toBeLessThan((stood - ground) * 0.86);
    expect(height(root, 'head')).toBeGreaterThan(ground);
    mind.does = null;
    expect(run(me, mind, 5)).toEqual(['rise', null]);
    expect(height(root, 'hips')).toBeCloseTo(stood, 1);
  });

  it('is up at once when there is a fight, but for a monster of the wild, which has to get there, struck or not', () => {
    const { me } = at(), mind = { does: 'sleep', lastHit: 0, hitDirection: new Vector3(0, 0, 1) };
    run(me, mind, 9);
    mind.isAggro = true;
    expect(run(me, mind, 0.1)).toEqual([null]);
    for (const struck of [{}, { lastHit: 1000, staggerUntil: 3000 }]) {
      const m = at().me, foe = { does: 'sleep', natural: true, lastHit: 0, hitDirection: new Vector3(0, 0, 1) };
      run(m, foe, 9);
      Object.assign(foe, { isAggro: true, ...struck });
      expect(run(m, foe, 0.1)).toEqual(['rise']);
    }
  });
});

describe('a hound', () => {
  const at = (name) => { const root = skeleton(`render/models/${name}.glb`); return { root, me: makeRecorded(root, movesOf(name)) }; };

  it('walks, trots and gallops with its paws on the ground it covers', () => {
    const { root, me } = at('mob-duskhound'), paw = root.getObjectByName('foot_L'), p = new Vector3();
    for (const mps of [1.7, 3.5, 7]) {
      for (let k = 0; k < 90; k++) stepRecorded(me, null, DT, mps, k, k);
      const down = [];
      let was = null;
      for (let k = 0; k < 120; k++) {
        stepRecorded(me, null, DT, mps, k, k);
        root.updateMatrixWorld(true);
        paw.getWorldPosition(p);
        if (was !== null) down.push([p.y, (p.z - was) / DT]);
        was = p.z;
      }
      const low = Math.min(...down.map((d) => d[0])), backs = down.filter((d) => d[0] < low + 0.03).map((d) => -d[1]).sort((a, b) => a - b);
      expect(backs[backs.length >> 1] / mps, `at ${mps} m/s`).toBeGreaterThan(0.72);
      expect(backs[backs.length >> 1] / mps, `at ${mps} m/s`).toBeLessThan(1.3);
    }
  });

  it('snaps as it strikes, though no wind-up was told, is glad at a pat and howls', () => {
    const { me } = at('pet-storm-pup'), mind = { lastAttackTime: 0, happyUntil: 0, howlUntil: 0 };
    stepRecorded(me, mind, DT, 0, 1000, 1000);
    mind.lastAttackTime = 1010;
    stepRecorded(me, mind, DT, 0, 1016, 1016);
    expect(me.body.clip?.name).toBe('bite');
    for (let now = 1016; now < 3000; now += 16) stepRecorded(me, mind, DT, 0, now, now);
    mind.happyUntil = 5000;
    stepRecorded(me, mind, DT, 0, 3016, 3016);
    expect(me.body.clip?.name).toBe('joy');
    mind.howlUntil = 5000;
    stepRecorded(me, mind, DT, 0, 3032, 3032);
    expect(me.body.clip?.name).toBe('howl');
  });
});

it('reads a blow by the struck body\'s own sides', () => {
  expect(sideOf(0, -1, 0).side).toBe('F'); // facing +z, pushed back
  expect(sideOf(0, 1, 0).side).toBe('B');
  expect(sideOf(-1, 0, 0).side).toBe('L'); // pushed to its right: it came from its left
  expect(sideOf(1, 0, 0).side).toBe('R');
  expect(sideOf(-1, 0, Math.PI / 2).side).toBe('F');
});

describe.each(['mob-siltwarden', 'boss-gloam'])("a mission's guardian, %s", (name) => {
  const motion = movesOf(name);
  const stand = () => { const root = skeleton(`render/models/${name}.glb`); return { root, me: makeRecorded(root, motion) }; };

  it('wakes, and is not taken for one that was struck', () => {
    const { me } = stand(), e = { rotation: 0, staggerUntil: 3600 };
    stepRecorded(me, e, DT, 0, 1000, 1000);
    expect(me.body.clip?.name).toBe('wake');
  });

  it('has the breaking of what it wears written on it', () => {
    const { me } = stand(), e = { rotation: 0, lastHit: 500, hitDirection: new Vector3(0, 0, -1) };
    stepRecorded(me, e, DT, 0, 1000, 1000);
    Object.assign(e, { crackedAt: 1010, staggerUntil: 2400 });
    stepRecorded(me, e, DT, 0, 1016, 1016);
    expect(me.body.clip?.name).toBe('crack');
  });
});

it('lands with its feet as its wave leaves them', () => {
  const root = skeleton('render/models/mob-siltwarden.glb'), me = makeRecorded(root, movesOf('mob-siltwarden'));
  const e = { rotation: 0, lastHit: 500, warnAt: 1000 }, sole = new Vector3(), low = [];
  for (let now = 1000; now < 1000 + WARDEN.stampWarnMs + 60; now += DT * 1000) {
    stepRecorded(me, e, DT, 0, now, now);
    root.updateMatrixWorld(true);
    low.push(Math.min(...['foot_L', 'foot_R'].map((f) => root.getObjectByName(f).getWorldPosition(sole).y)));
  }
  const at = (ms) => low[Math.round(ms / (DT * 1000))], floor = low[0];
  expect(at(WARDEN.stampWarnMs - 250), 'it never left the ground').toBeGreaterThan(floor + 0.3);
  expect(at(WARDEN.stampWarnMs)).toBeLessThan(floor + 0.12);
});

describe('a wave of husks is no drill', () => {
  const pose = (way, mps, who = 'mob-husk') => {
    const root = skeleton(`render/models/${who}.glb`), me = makeRecorded(root, movesOf(who)), v = new Vector3();
    me.body.begin(0.25, way);
    for (let i = 0; i < 30; i++) stepRecorded(me, { type: 'zombie', rotation: 0 }, DT, mps, 0, 0);
    me.body.stand('idle');
    me.body.step(1 / 60, mps, 0);
    root.updateMatrixWorld(true);
    return ['hand_L', 'hand_R', 'head', 'foot_L'].map((n) => root.getObjectByName(n).getWorldPosition(v).toArray());
  };
  const apart = (a, b) => Math.max(...a.map((p, i) => Math.hypot(...p.map((x, k) => x - b[i][k]))));

  it.each([['stand', 0], ['shamble', 0.7], ['run', 3.2]])('three side by side %s each their own way', (_, mps) => {
    const [a, b, c] = [0, 1, 2].map((way) => pose(way, mps));
    for (const d of [apart(a, b), apart(b, c), apart(a, c)]) expect(d).toBeGreaterThan(0.08);
    expect(apart(a, pose(3, mps)), 'and the fourth as the first').toBeLessThan(1e-6);
  });

  it.each([0, 0.9, 3])('nor are two Bonepickers at %s m/s', (mps) => { expect(apart(pose(0, mps, 'mob-bonepicker'), pose(1, mps, 'mob-bonepicker'))).toBeGreaterThan(0.08); });
});
