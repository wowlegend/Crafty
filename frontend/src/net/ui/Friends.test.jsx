// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import * as THREE from 'three';
import { whenDrawn, whenLoaded } from '../../../tests/_support/whenLoaded.js';

// tests/gates/_r3f.jsx says why the ESM build. drei's Outlines would bring in the other one.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('../../render/Outlines.jsx', () => ({ Outlines: () => null }));

const { modelsFromDisk } = await import('../../../tests/render/_modelsFromDisk.js');
modelsFromDisk();
const { mountR3F } = await import('../../../tests/gates/_r3f.jsx');
const { act } = await import('@react-three/fiber');
const { default: Friends, EYE_OVER_FEET_M } = await import('./Friends.jsx');
const { lookOver, shade, wayGone } = await import('../../render/shadowCasters.ts');
const { SHIN_M } = await import('../../render/heroBody.tsx');
const { GameMethods } = await import('../../GameMethods.ts');
const { useGameStore } = await import('../../store/useGameStore.jsx');
const { heroMoves } = await import('../../motion/heroMoves.ts');
const { movesFor } = await import('../../fight/friendFight.ts');
const { EMOTE_KINDS, EMOTE_MS } = await import('./emotes.js');

const moveOf = (name) => movesFor('sword').indexOf(name) + 1;
const ANKLE_M = 0.067; // the ankle over its sole
const friend = (over = {}) => ({
  id: 1, name: [1, 2], colour: 0, x: 0, y: EYE_OVER_FEET_M, z: 0, yaw: 0, pitch: 0, alive: true, grounded: true, dodging: false,
  beast: null, weapon: 'Iron Sword', health: 1, level: 3, away: false, swingAt: 0, swingStep: 0, heavy: false,
  castAt: 0, spell: null, hurtAt: 0, act: 0, acts: 0, actMs: 0, guard: 0, emote: null, ways: {}, ...over,
});

let now, mounted;
beforeEach(() => {
  now = 50000;
  mounted = null;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(async () => {
  await mounted?.unmount();
  vi.restoreAllMocks();
});

async function world(list) {
  const root = await mountR3F(<Friends friends={() => list} version={0} />);
  mounted = root;
  const { scene, camera } = root.three();
  camera.position.set(0, 1.62, 5);
  if (list.some((f) => !f.beast)) expect(await whenLoaded(() => scene.getObjectByName('friend-body'), () => root.step(1)), 'SETUP: the body has not loaded').toBeTruthy();
  return {
    root, scene, camera,
    bodies: () => { const out = []; scene.traverse((o) => { if (o.name === 'friend') out.push(o); }); return out; },
    find: (name) => { let hit = null; scene.traverse((o) => { if (o.name === name) hit ??= o; }); return hit; },
    async step(n = 1, each = null, dt = 1 / 60) {
      for (let i = 0; i < n; i++) { now += dt * 1000; each?.(dt); await root.step(1, dt); }
      scene.updateMatrixWorld(true);
    },
    at: (o, x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z).applyMatrix4(o.matrixWorld),
  };
}

describe('their shadow', () => {
  it('is drawn anew as they walk or strike, and not while they stand or are far away', async () => {
    const f = friend();
    const w = await world([f]);
    shade.ends = [56];
    /** How far the sun's map is told that they went in half a second, metres. */
    const goes = async (each) => {
      let from = 0;
      for (let i = 0; i < 32; i++) {
        await w.step(1, each);
        const seen = [];
        w.scene.traverseVisible((o) => { seen.push(o); });
        lookOver(seen);
        if (i === 1) from = wayGone[0];
      }
      return wayGone[0] - from;
    };
    await heroMoves('sword', true); // on a slow machine they took their first stance in the middle of what is measured
    await w.step(60); // their cloak comes to rest
    expect(await goes(null), 'standing').toBeLessThan(0.15);
    expect(await goes((dt) => { f.x += 5 * dt; }), 'walking').toBeGreaterThan(2);
    await w.step(30);
    Object.assign(f, { act: moveOf('light1'), acts: 1 });
    expect(await goes((dt) => { f.actMs += dt * 1000; }), 'striking').toBeGreaterThan(0.5);
    f.act = 0;
    f.x = 200;
    await w.step(2);
    expect(await goes((dt) => { f.x += 5 * dt; }), 'far away').toBe(0);
  });
});

describe('who is here', () => {
  it('a join mounts one body and a leave takes it away, and nothing else renders', async () => {
    const list = [friend()];
    let version = 1;
    let read = 0;
    let render;
    const App = () => {
      const [, set] = React.useState(0);
      render = () => set((n) => n + 1);
      return <Friends friends={() => { read++; return list; }} version={version} />;
    };
    const root = mounted = await mountR3F(<App />);
    const ids = () => { const out = []; root.three().scene.traverse((o) => { if (o.name === 'friend') out.push(o.userData.friend); }); return out; };
    expect(ids()).toEqual([1]);
    const before = read;
    await act(async () => render());
    expect(read, 'the same version must not render the friends again').toBe(before);
    list.push(friend({ id: 2, x: 3 })); version++;
    await act(async () => render());
    expect(ids()).toEqual([1, 2]);
    await root.step(3);
    list.shift(); version++;
    await act(async () => render());
    expect(ids()).toEqual([2]);
    await root.step(3);
  });

  it('stands with its soles where the player\'s own stand, looking where they look', async () => {
    const f = friend({ x: 4, y: 12 + EYE_OVER_FEET_M, z: -3, yaw: 0.8 });
    const w = await world([f]);
    await w.step(30);
    for (const side of ['shin_L', 'shin_R']) expect(w.at(w.find(side), 0, -SHIN_M, 0).y).toBeCloseTo(12, 1);
    const head = w.find('head');
    const ahead = w.at(head, 0, 0, 1).sub(w.at(head)).setY(0).normalize();
    expect(ahead.dot(new THREE.Vector3(-Math.sin(0.8), 0, -Math.cos(0.8)))).toBeGreaterThan(0.97);
  });
});

describe('what carries them', () => {
  it('they sit as high as it seats them, face along it, and are on their own feet again once they are off', async () => {
    const f = friend({ yaw: 0 });
    const w = await world([f]);
    const eyes = () => w.at(w.find('head')).y;
    await whenLoaded(() => { w.find('head').getWorldPosition(new THREE.Vector3()); return eyes() > 1.2 && w.find('friend-body'); }, () => w.root.step(1));
    await w.step(60);
    const foot = eyes();
    f.ways.ride = [0, 240, 157];
    await w.step(90);
    expect(eyes() - foot, 'how much higher').toBeGreaterThan(2);
    const ahead = w.at(w.find('hips'), 0, 0, 1).sub(w.at(w.find('hips'))).setY(0).normalize();
    expect(ahead.x, 'along the saddle, west, though they look north').toBeLessThan(-0.7);
    delete f.ways.ride;
    await w.step(120);
    expect(eyes()).toBeCloseTo(foot, 1);
  });
});

describe('the feet keep pace with the ground', () => {
  // A leg swings back while its sole is planted. As a sole passes back under the hip it must be on the ground and hardly
  // moving over it; a stride out of step with the speed, or run the wrong way, slides it or passes it in the air.
  it.each([[1.5, 0], [5, 0], [14, 0], [5, Math.PI], [6, Math.PI / 2]])('at %s m/s, %s rad off where they look', async (speed, off) => {
    const f = friend();
    const w = await world([f]);
    const way = [-Math.sin(off), -Math.cos(off)];
    const walk = (dt) => { f.x += way[0] * speed * dt; f.z += way[1] * speed * dt; };
    await w.step(60, walk);
    const legs = [w.find('foot_L'), w.find('foot_R')], hips = w.find('hips');
    const along = (v) => v.x * way[0] + v.z * way[1];
    const read = () => { const hip = along(w.at(hips)); return legs.map((s) => { const v = w.at(s, 0, -ANKLE_M, 0); return { over: along(v), ahead: along(v) - hip, up: v.y }; }); };
    let last = read(), planted = 0;
    const dt = 1 / 240;
    for (let i = 0; i < 400; i++) {
      await w.step(1, walk, dt);
      const next = read();
      next.forEach((sole, k) => {
        if (!(last[k].ahead > 0 && sole.ahead <= 0)) return;
        planted++;
        expect(Math.abs(sole.over - last[k].over) / dt / speed, 'the planted sole slides').toBeLessThan(0.2);
        expect(sole.up, 'the planted sole is in the air').toBeLessThan(0.06);
      });
      last = next;
    }
    expect(planted).toBeGreaterThan(1);
  });

  it('takes quicker, longer strides the faster it goes, and none standing still', async () => {
    const beats = async (speed) => {
      const f = friend();
      const w = await world([f]);
      const leg = w.find('thigh_L');
      let crossings = 0, was = 0;
      await w.step(60, (dt) => { f.z -= speed * dt; });
      for (let i = 0; i < 180; i++) {
        await w.step(1, (dt) => { f.z -= speed * dt; });
        const sign = Math.sign(leg.rotation.x + 0.05);
        if (was && sign !== was) crossings++;
        was = sign;
      }
      await w.root.unmount(); mounted = null;
      return crossings / 6; // strides a second
    };
    const [still, walk, run] = [await beats(0), await beats(1.5), await beats(14)];
    expect(still).toBe(0);
    expect(walk).toBeGreaterThan(0.5);
    expect(run).toBeGreaterThan(walk * 2);
    expect(run, 'no legs blur past four strides a second').toBeLessThan(4);
  });
});

describe('what they are doing shows', () => {
  const blade = (w) => w.at(w.find('fistR'), 0, 0, 1);

  it('the cut their browser says they are in is the cut their blade makes, at the moment it says', async () => {
    const f = friend();
    const w = await world([f]);
    await w.step(20);
    const sweep = async (name) => {
      Object.assign(f, { act: moveOf(name), acts: f.acts + 1, actMs: 0 });
      const on = (dt) => { f.actMs += dt * 1000; };
      let least = Infinity, most = -Infinity;
      for (let i = 0; i < 26; i++) { await w.step(1, on); const { x } = blade(w); least = Math.min(least, x); most = Math.max(most, x); }
      const held = blade(w); await w.step(4); // they are held in what they cut: so are they here
      expect(blade(w).distanceTo(held)).toBeLessThan(0.2);
      Object.assign(f, { act: 0, acts: f.acts + 1, actMs: 0 });
      await w.step(40);
      return most - least;
    };
    expect(await sweep('light1')).toBeGreaterThan(0.8);
    expect(await sweep('light2')).toBeGreaterThan(0.8);
  });

  it('a swing that only counts, from the saddle or the water, is seen too', async () => {
    const f = friend();
    const w = await world([f]);
    await w.step(20);
    f.swingAt = now; f.swingStep = 1;
    let least = Infinity, most = -Infinity;
    for (let i = 0; i < 45; i++) { await w.step(1); const { x } = blade(w); least = Math.min(least, x); most = Math.max(most, x); }
    expect(most - least).toBeGreaterThan(0.6);
  });

  it('shows the weapon they hold, a knife in each fist for a pair, and the wand with empty hands', async () => {
    const f = friend({ weapon: 'Diamond Sword' });
    const w = await world([f]);
    const inHand = async (mesh) => {
      const held = await whenLoaded(() => {
        const fists = [];
        w.scene.traverse((o) => { if (o.name === 'held-outside') fists.push(o); });
        return fists.length && fists.every((g) => g.getObjectByName(mesh)) ? fists : null;
      }, () => w.step());
      expect(held, `${mesh} is not in hand`).toBeTruthy();
      return held;
    };
    const [sword] = await inHand('sword-diamond');
    expect(sword.parent.name).toBe('fistR');
    const front = w.at(sword, 0, 0.6, 0).sub(w.at(sword)); // where the blade points: forward of the body, which looks down -Z
    expect(front.z).toBeLessThan(-0.3);
    f.weapon = 'Twin Knives';
    expect((await inHand('twin-knives')).map((g) => g.parent.name).sort()).toEqual(['fistL', 'fistR']);
    for (const nothing of [null, 'constructor']) { f.weapon = nothing; expect(await inHand('wand')).toHaveLength(1); }
  });

  it('a friend who fishes has the rod before them in both hands, and no sword in them; who goes far off leaves no line behind', async () => {
    const f = friend();
    const w = await world([f]);
    expect(await whenLoaded(() => w.find('held-outside'), () => w.step(1)), 'SETUP: the sword').toBeTruthy();
    f.gliding = true;
    await w.step(30); // the sword is on their back when the line goes out
    f.gliding = false; f.rod = 1;
    const float = () => { let hit = null; w.scene.traverse((o) => { if (o.material?.type === 'MeshLambertMaterial' && o.geometry?.type === 'SphereGeometry') hit = o; }); return hit; };
    expect(await whenLoaded(float, () => w.step(1)), 'SETUP: the rod').toBeTruthy();
    await w.step(90);
    const body = w.bodies()[0].getObjectByName('fistR'), R = body.getWorldPosition(new THREE.Vector3()), hand = w.find('hand_R').getWorldPosition(new THREE.Vector3());
    const way = new THREE.Vector3(0, 0, 1).transformDirection(body.matrixWorld), to = w.find('fistL').getWorldPosition(new THREE.Vector3()).sub(R);
    expect(R.distanceTo(hand), 'the rod is in the hand').toBeLessThan(0.15);
    expect(to.addScaledVector(way, -to.dot(way)).length(), 'the other hand is on it').toBeLessThan(0.07);
    expect(w.find('held-outside').visible).toBe(false);
    expect(float().parent.visible).toBe(true);
    f.x = 400;
    await w.step(3);
    expect(float().parent.visible).toBe(false);
  });

  it('wears the hero they chose, and changes when they do', async () => {
    const f = friend({ hero: 0 });
    const w = await world([f]);
    expect(w.find('tail3'), 'only the Wayfinder has a braid').toBe(null);
    f.hero = 1;
    await whenDrawn(() => w.find('tail3'), () => w.step());
  });

  it('a downed friend lies down, then sinks to a marker, and stands again', async () => {
    const f = friend();
    const w = await world([f]);
    await w.step(10);
    const tall = () => w.at(w.find('head')).y;
    expect(tall()).toBeGreaterThan(1.2);
    f.alive = false;
    await w.step(60);
    expect(tall()).toBeLessThan(0.7);
    expect(w.find('friend-marker').visible).toBe(false);
    await w.step(130);
    expect(w.find('friend-marker').visible).toBe(true);
    f.alive = true;
    await w.step(60);
    expect(tall()).toBeGreaterThan(1.2);
    expect(w.find('friend-marker').visible).toBe(false);
  });

  it('has no name or marker across a filmed moment', async () => {
    const f = friend({ z: -10 });
    const w = await world([f]);
    const shown = async (z) => { f.z = z; await w.step(2); return ['friend-tag', 'friend-marker'].map((name) => w.find(name).visible); };
    useGameStore.setState({ missionShot: { from: [0, 0, 0] } });
    const filmed = [await shown(-10), await shown(-60)];
    useGameStore.setState({ missionShot: null });
    expect([filmed, await shown(-10), await shown(-60)]).toEqual([[[false, false], [false, false]], [true, false], [false, true]]);
  });

  it('trades the name for a marker of one size on the screen, far off', async () => {
    const f = friend({ z: -10 });
    const w = await world([f]);
    await w.step(2);
    expect(w.find('friend-tag').visible).toBe(true);
    expect(w.find('friend-marker').visible).toBe(false);
    const size = async (z) => {
      f.z = z;
      await w.step(2);
      const m = w.find('friend-marker');
      expect(m.visible).toBe(true);
      expect(w.find('friend-tag').visible).toBe(false);
      return m.scale.y / m.position.distanceTo(w.camera.position);
    };
    expect(await size(-60)).toBeCloseTo(await size(-900), 5);
  });
});

describe('the emotes', () => {
  it.each(EMOTE_KINDS)('%s moves the body, shows its picture, and ends', async (kind) => {
    const f = friend();
    const w = await world([f]);
    await w.step(20);
    const pose = () => { const out = []; for (const b of ['arm_L', 'fore_L', 'arm_R', 'spine', 'head']) out.push(...w.find(b).rotation.toArray().slice(0, 3)); return out; };
    const apart = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    const rest = pose();
    f.emote = { kind, at: now };
    await w.step(50);
    expect(apart(pose(), rest)).toBeGreaterThan(0.3);
    await w.step(Math.ceil(EMOTE_MS / 1000 * 60));
    expect(apart(pose(), rest)).toBeLessThan(0.15);
  });
});

describe('a record with holes in it', () => {
  it.each([
    ['only an id', { id: 5 }],
    ['nonsense in every field', { id: 6, name: 'x', colour: 'length', x: NaN, y: null, z: 'a', yaw: undefined, pitch: Infinity, beast: 'toString', weapon: 7, health: NaN, level: 'x', swingAt: 'now', swingStep: 9, castAt: {}, spell: 'constructor', hurtAt: -4, emote: { kind: 'valueOf', at: 49999 } }],
    ['an emote with no time', friend({ emote: { kind: 'wave' } })],
    ['words of what they do cut short', friend({ ways: { ride: [7], pup: [2, 5], hold: [9], hook: [1, 2] } })],
    ['all they can do at once', friend({ ways: { ride: [0], pup: [3, 100, 0, 100, 0, 1, 1, 1], hold: [2], hook: [300, 900, 0, 1] } })],
    ['every beast form', friend({ beast: 'ice', swingAt: 49990, castAt: 49990, spell: 'fireball' })],
  ])('%s draws and never writes NaN', async (_, f) => {
    const w = await world([f]);
    await w.step(5);
    f.dodging = true; f.alive = undefined;
    await w.step(5);
    w.scene.traverse((o) => expect(o.matrixWorld.elements.every(Number.isFinite), o.name || o.type).toBe(true));
  });
});

describe('aboard the ship', () => {
  const hull = { yaw: 0, rudder: 0 }, turn = new THREE.Quaternion();
  const ship = { hull: () => hull, turn, onShip: (p, out) => out.set(p.x, p.y, p.z).applyQuaternion(turn) };
  const heel = () => turn.setFromEuler(new THREE.Euler(0.03, hull.yaw, 0.05, 'YXZ'));
  /** The friend's record as the session has it: their place on her decks, and in the world by way of her. */
  const at = (f, x, z, yaw) => { f.deck = { x, y: 3, z, yaw }; heel(); const p = ship.onShip(f.deck, new THREE.Vector3()); Object.assign(f, { x: p.x, y: p.y + EYE_OVER_FEET_M, z: p.z, yaw: yaw + hull.yaw }); };
  const body = (w) => w.find('friend').children[0];
  const inBody = (w, bone) => body(w).worldToLocal(w.find(bone).getWorldPosition(new THREE.Vector3()));
  beforeEach(() => { GameMethods.ship = ship; hull.yaw = 0; });
  afterEach(() => { GameMethods.ship = null; useGameStore.setState({ helm: -1 }); });
  /** Their own moves come after the body does. */
  const alive = async (w) => { for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 25)); await w.step(4); } };

  it('they face where they look, whichever way she lies, and turn with her where they stand', async () => {
    const f = friend();
    at(f, 0, 0, 0);
    const w = await world([f]);
    await alive(w);
    const off = () => { const a = new THREE.Vector3(0, 0, 1).applyQuaternion(body(w).getWorldQuaternion(new THREE.Quaternion())); return a.setY(0).normalize().angleTo(new THREE.Vector3(-Math.sin(f.yaw), 0, -Math.cos(f.yaw))); };
    for (const [yaw, look] of [[0, 0], [1, -1], [3, 0], [0, 3], [2, 1]]) {
      hull.yaw = yaw;
      at(f, 0, 0, look);
      await w.step(240);
      expect(off(), `she lies at ${yaw}, they look ${look} from her bow`).toBeLessThan(0.12);
    }
    let worst = 0;
    await w.step(90, (dt) => { hull.yaw += 0.6 * dt; at(f, 0, 0, 1); worst = Math.max(worst, off()); });
    expect(worst, 'under way in a turn').toBeLessThan(0.12);
  });

  it('they do not spin round as they climb onto the giant\'s back or step off it, whichever way the ship lies somewhere else', async () => {
    const f = friend({ yaw: 0.4 }), back = { yaw: 2.2 };
    hull.yaw = -1;
    GameMethods.mission = { deck: () => ({ hull: () => ({ yaw: back.yaw, rudder: 0 }), turn: turn.setFromEuler(new THREE.Euler(0, back.yaw, 0)), onShip: (p, out) => out.set(p.x, p.y, p.z).applyQuaternion(turn) }) };
    const w = await world([f]);
    await alive(w);
    const faces = () => new THREE.Vector3(0, 0, 1).applyQuaternion(body(w).getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
    await w.step(120);
    const was = faces();
    let worst = 0;
    const still = async () => { for (let i = 0; i < 40; i++) { await w.step(1); worst = Math.max(worst, faces().angleTo(was)); } };
    try {
      f.deck = { x: 0, y: 0, z: 0, yaw: 0.4 - back.yaw, on: 'giant' };
      await still();
      expect(worst, 'climbing on').toBeLessThan(0.15);
      f.deck = null;
      await still();
      expect(worst, 'stepping off').toBeLessThan(0.15);
    } finally { GameMethods.mission = null; }
  });

  it('they walk to her bow with their feet before them, though she sails east', async () => {
    const f = friend();
    hull.yaw = Math.PI / 2;
    at(f, 0, 4, 0);
    const w = await world([f]);
    await alive(w);
    let z = 4;
    await w.step(60, (dt) => { z -= 3 * dt; at(f, 0, z, 0); });
    const long = [], aside = [];
    await w.step(60, (dt) => { z -= 3 * dt; at(f, 0, z, 0); w.scene.updateMatrixWorld(true); const p = inBody(w, 'foot_L'); long.push(p.z); aside.push(p.x); });
    const span = (a) => Math.max(...a) - Math.min(...a);
    expect(span(long)).toBeGreaterThan(0.4);
    expect(span(aside)).toBeLessThan(span(long) / 3);
  });

  it('whoever steers her has a hand on each side of the wheel, and not on a sword', async () => {
    const f = friend();
    at(f, 0, 5.5, 0);
    const w = await world([f]);
    await alive(w);
    useGameStore.setState({ helm: f.id });
    await w.step(90);
    const [l, r] = ['hand_L', 'hand_R'].map((n) => inBody(w, n));
    for (const p of [l, r]) { expect(p.z, 'before the chest').toBeGreaterThan(0.25); expect(p.y).toBeGreaterThan(0.8); }
    expect(l.x - r.x, 'one to each side').toBeGreaterThan(0.2);
  });
});
