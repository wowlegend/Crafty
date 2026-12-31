// The people of the Hearth and the road, by the files that ship: real bodies at a person's height, standing on the ground, with recorded
// moves; and Mara's hammer comes down on her anvil.
import { readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { makeFolkMind, stepFolk, WAVE_AGAIN_MS } from '../../src/render/folk.ts';
import { BodyMotion } from '../../src/motion/body.ts';
import { LivingBody } from '../../src/motion/life.ts';
import { ERRANDS } from '../../src/world/hubErrands.ts';
import { makeRecorded, stepRecorded } from '../../src/render/recorded.ts';
import { soundOfWork } from '../../src/render/workSounds.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { movesOf, skeleton } from './_bodies.js';
import { withoutPictures } from './_modelsFromDisk.js';

const FOLK = { 'hub-smith': 'work', 'hub-merchant': 'work', 'hub-guide': 'fidget', 'hub-healer': 'work', 'hub-captain': 'fidget', 'hub-kid': 'fidget', 'hub-mother': 'work', 'hub-father': 'work', 'mob-settler-a': 'fidget', 'mob-settler-b': 'fidget', 'mob-settler-c': 'fidget', 'mob-settler-d': 'fidget' };
const DT = 1 / 60, at = (name) => new URL(`../../src/render/models/${name}.glb`, import.meta.url);

// Everyone on a person's skeleton whose moves are all recorded, the dead ones too.
describe.each([...Object.keys(FOLK), 'mob-bonepicker', 'mob-emberhusk'])('%s', (name) => {
  it('is one body in baked maps, inside its budget', () => {
    expect(statSync(at(name)).size).toBeLessThan(1_400_000);
    const { json } = withoutPictures(readFileSync(at(name)));
    const cost = (n) => json.accessors[json.meshes.find((m) => m.name === n).primitives[0].indices].count / 3;
    expect(json.meshes).toHaveLength(2);
    expect(cost(name)).toBeLessThan(26_000);
    expect(cost(`${name}-far`), 'what a shadow and a far body cost').toBeLessThan(4500);
    expect(json.materials[0].normalTexture).toBeTruthy();
    expect(json.skins[0].joints.length).toBeLessThan(44);
  });
});

describe.each(Object.keys(FOLK))('%s', (name) => {
  const motion = movesOf(name), foot = name.startsWith('hub') ? -0.5 : -0.6;
  const stand = () => { const root = skeleton(`render/models/${name}.glb`); return { root, body: new BodyMotion(root, motion), mind: makeFolkMind() }; };

  it('is a person\'s height and keeps both feet on the ground, whatever it does', () => {
    const { root, body } = stand(), v = new THREE.Vector3(), y = (bone) => root.getObjectByName(bone).getWorldPosition(v).y - foot;
    for (const clip of [null, 'wave', FOLK[name]]) {
      body.play(clip, { blend: 1 });
      for (let i = 0; i < 90; i++) {
        body.step(DT);
        root.updateMatrixWorld(true);
        expect(Math.min(y('foot_L'), y('foot_R')), clip ?? 'standing').toBeGreaterThan(0.03);
        expect(Math.min(y('foot_L'), y('foot_R')), clip ?? 'standing').toBeLessThan(0.13);
      }
      if (!clip) { expect(y('head')).toBeGreaterThan(name === 'hub-kid' ? 0.85 : 1.1); expect(y('head')).toBeLessThan(1.7); }  // Wren is old, small and bent
    }
  });

  it('waves as you come up, once, and goes about its own again when you have gone', () => {
    const { body, mind } = stand();
    let now = 0;
    const go = (s, met) => { const seen = new Set(); for (let i = 0; i < s * 60; i++) { now += DT * 1000; stepFolk(mind, body, { met, stops: true, standing: true, doing: name.startsWith('hub') ? 'work' : undefined }, now); if (body.clip) seen.add(body.clip.name); if (body.clip && body.done) body.play(null); body.step(DT); } return [...seen]; };
    expect(go(1, false)).toEqual([]);
    expect(go(4, true)).toEqual(['wave']);
    expect(go(20, false)).toEqual([FOLK[name]]);
    expect(go(4, true).filter((c) => c === 'wave'), 'so soon again').toEqual([]);
    go(WAVE_AGAIN_MS / 1000, false);
    expect(go(4, true)).toContain('wave');
  });
});

describe('a neighbour out about the village', () => {
  const ROLES = { smith: 'hub-smith', merchant: 'hub-merchant', guide: 'hub-guide', healer: 'hub-healer' };
  /** What the body does, clip by clip, while its day has it `doing` that. */
  const live = (role, doing, s, more = {}) => {
    const root = skeleton(`render/models/${ROLES[role]}.glb`), body = new LivingBody(root, movesOf(ROLES[role])), mind = makeFolkMind(), seen = [], hips = new THREE.Vector3();
    let now = 0;
    const go = (doing, s) => { for (let i = 0; i < s * 60; i++) { now += DT * 1000; stepFolk(mind, body, { met: false, stops: true, standing: true, doing, clock: now, ...more }, now); const n = body.clip?.name; if (n && n !== seen[seen.length - 1]) seen.push(n); body.go(DT, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, ground: true }); } root.updateMatrixWorld(true); return root.getObjectByName('hips').getWorldPosition(hips).y + 0.5; };
    return { up: go(doing, s), seen, go };
  };

  it.each(Object.keys(ERRANDS))('%s has a move for all they go to do', (role) => {
    for (const { does } of ERRANDS[role]) expect([...movesOf(ROLES[role]).clips.keys()]).toContain(does);
  });
  it('sits down on the bench, stays there, and gets up before they walk', () => {
    const { up, seen, go } = live('guide', 'sit', 12);
    expect(seen).toEqual(['sitDown', 'sit']);
    expect(up, 'the seat is 0.53 m up').toBeGreaterThan(0.56);
    expect(up).toBeLessThan(0.7);
    expect(go(undefined, 2.6)).toBeGreaterThan(0.85);
    expect(seen).toEqual(['sitDown', 'sit', 'rise']);
  });
  it('talks in turn with the other, who nods', () => {
    const one = live('smith', 'talk', 24, { first: true }).seen, two = live('merchant', 'talk', 24).seen;
    expect(one).toEqual(['talk', 'nod', 'talk', 'nod']);
    expect(two).toEqual(['nod', 'talk', 'nod', 'talk']);
  });
  it('is given planted feet only where it is told each frame where it stands: a stone knight with the same moves walks by his speed', () => {
    const root = () => skeleton('render/models/hub-smith.glb'), moves = movesOf('hub-smith');
    expect(makeRecorded(root(), moves, true).life).toBeTruthy();
    expect(makeRecorded(root(), moves).life).toBe(null);
  });
  it('lets go of what it was at to turn, for with that in hand its feet could not step round', () => {
    const one = live('guide', 'fidget', 4);
    expect(one.seen).toContain('fidget');
    const root = skeleton('render/models/hub-healer.glb'), body = new LivingBody(root, movesOf('hub-healer')), mind = makeFolkMind();
    body.play('tend');
    stepFolk(mind, body, { met: false, stops: true, standing: true, doing: undefined, turning: true }, 0);
    expect(body.clip).toBe(null);
  });
  it.each([['hub-healer', 1.15], ['hub-healer', 1.55], ['hub-smith', 1.4], ['hub-guide', 1.1], ['hub-merchant', 1.3], ['mob-settler-a', 1.2], ['mob-settler-b', 1.15], ['mob-settler-c', 1.15], ['mob-settler-d', 1.2], ['mob-settler-b', 2.2]])('%s walks at %s m/s with one foot or the other still, however low they carry the other', (name, v) => {
    const root = skeleton(`render/models/${name}.glb`), body = new LivingBody(root, movesOf(name)), g = new THREE.Group().add(root), at = { L: new THREE.Vector3(), R: new THREE.Vector3() }, p = new THREE.Vector3();
    let slid = 0, n = 0;
    for (let k = 0, z = 0; k < 480; k++) {
      z += v * DT;
      body.go(DT, { x: 0, y: 0, z, vx: 0, vy: 0, vz: v, yaw: 0, ground: true });
      g.position.z = z; g.updateMatrixWorld(true);
      let least = Infinity;
      for (const s of ['L', 'R']) { root.getObjectByName(`foot_${s}`).getWorldPosition(p); least = Math.min(least, Math.hypot(p.x - at[s].x, p.z - at[s].z)); at[s].copy(p); }
      if (k > 90) { slid += least; n++; }
    }
    expect(slid / (n * DT * v)).toBeLessThan(0.08);
  });
  it('turns to face you by steps: one foot or the other holds its place all through', () => {
    const root = skeleton('render/models/hub-smith.glb'), me = makeRecorded(root, movesOf('hub-smith'), true), turns = new THREE.Group().add(root), at = { L: new THREE.Vector3(), R: new THREE.Vector3() }, v = new THREE.Vector3();
    let slid = 0;
    for (let k = -30; k < 150; k++) {
      me.stands.yaw = k < 0 ? 0 : 1.75; me.stands.y = -0.5;
      stepRecorded(me, { rotation: 0 }, DT, 0, 1000 + k * 16.7, 1000 + k * 16.7);
      turns.updateMatrixWorld(true);
      let least = Infinity;
      for (const s of ['L', 'R']) { root.getObjectByName(`foot_${s}`).getWorldPosition(v); least = Math.min(least, Math.hypot(v.x - at[s].x, v.z - at[s].z)); at[s].copy(v); }
      if (k > 0) slid += least;
    }
    expect(me.life.yaw).toBeCloseTo(1.75, 1);
    expect(slid).toBeLessThan(0.15);
  });
});

it.each(['mob-settler-a', 'mob-settler-b', 'mob-settler-c', 'mob-settler-d'])('%s gives when it is struck, and stays down when it falls', (name) => {
  const root = skeleton(`render/models/${name}.glb`), me = makeRecorded(root, movesOf(name), true), v = new THREE.Vector3();
  const at = (bone) => { root.updateMatrixWorld(true); return root.getObjectByName(bone).getWorldPosition(v).clone(); };
  const e = { rotation: 0, windupUntil: 0, lastHit: 0, hitDirection: new THREE.Vector3(0, 0, -1) };
  stepRecorded(me, e, DT, 0, 1000, 1000);
  const head = at('head'), hips = at('hips').y;
  e.lastHit = 1016;
  for (let k = 1; k <= 5; k++) stepRecorded(me, e, DT, 0, 1000 + k * 16.7, 1000 + k * 16.7);
  expect(at('head').z).toBeLessThan(head.z - 0.02);
  for (let k = 0; k < 120; k++) stepRecorded(me, { ...e, dyingUntil: 5000 }, DT, 0, 3000 + k * 16.7, 3000);
  expect(at('hips').y + 0.6).toBeLessThan((hips + 0.6) * 0.4);
});

it('Mara strikes the anvil, and not the air beside it', () => {
  const root = skeleton('render/models/hub-smith.glb'), body = new BodyMotion(root, movesOf('hub-smith')), head = new THREE.Vector3();
  const { fists: { R: { shaft } } } = root.userData.fists ? root.userData : withoutPictures(readFileSync(at('hub-smith'))).json.scenes[0].extras;
  body.play('work', { blend: 1 });
  let low = Infinity;
  const struck = new THREE.Vector3();
  for (let i = 0; i < 204; i++) {
    body.step(DT);
    root.updateMatrixWorld(true);
    head.fromArray(shaft).multiplyScalar(0.27).applyQuaternion(root.getObjectByName('hand_R').getWorldQuaternion(new THREE.Quaternion())).add(root.getObjectByName('grip_R').getWorldPosition(new THREE.Vector3()));
    if (head.y < low) { low = head.y; struck.copy(head); }
  }
  // world/hubLayout.ts stands her there; the anvil of scripts/art/build-building.py is 0.62 m long, 0.24 deep, its face 0.885 m up.
  expect(Math.abs(struck.x + 0.26)).toBeLessThan(0.25);
  expect(Math.abs(struck.z - 0.88)).toBeLessThan(0.16);
  expect(struck.y + 0.5 - 0.885).toBeGreaterThan(0);
  expect(struck.y + 0.5 - 0.885).toBeLessThan(0.08);
});

it('Tansy does what she is given once, and stays down where she squats', () => {
  const root = skeleton('render/models/hub-kid.glb'), body = new BodyMotion(root, movesOf('hub-kid')), mind = makeFolkMind(), seen = [];
  let now = 1000;
  const go = (s, asks) => { for (let i = 0; i < s * 60; i++) { now += DT * 1000; stepFolk(mind, body, { met: false, stops: true, standing: true, ...asks }, now); body.step(DT); if (seen.at(-1) !== (body.clip?.name ?? '')) seen.push(body.clip?.name ?? ''); } };
  go(3, { plays: 'slash', playsFrom: 1000 });
  go(3, { plays: 'leap', playsFrom: 4000 });
  go(3, { plays: 'leap', playsFrom: 4000, doing: 'sit' });
  root.updateMatrixWorld(true);
  expect(root.getObjectByName('head').getWorldPosition(new THREE.Vector3()).y + 0.5).toBeLessThan(0.8);
  go(2, { plays: 'leap', playsFrom: 4000 });
  expect(seen.filter((x) => x)).toEqual(['slash', 'leap', 'sitDown', 'sit', 'rise']);
});

it('Odo stays on his knees among the hens though you come, looks up, and is on his feet before he goes', () => {
  const root = skeleton('render/models/hub-father.glb'), body = new BodyMotion(root, movesOf('hub-father')), mind = makeFolkMind(), v = new THREE.Vector3();
  let now = 1000;
  const go = (s, asks) => { for (let i = 0; i < s * 60; i++) { now += DT * 1000; stepFolk(mind, body, { met: false, stops: true, standing: true, ...asks }, now); body.step(DT); } root.updateMatrixWorld(true); return root.getObjectByName('head').getWorldPosition(v).y + 0.5; };
  expect(go(5, { doing: 'feed' })).toBeLessThan(1.3);
  expect(go(3, { doing: 'feed', met: true, tells: true })).toBeLessThan(1.3);
  expect(go(1, {})).toBeGreaterThan(1.45);
});

it.each(Object.keys(FOLK).filter((name) => name.startsWith('hub') && !/captain|kid/.test(name)))('%s has a cheer of their own, done before the next is due', (name) => {
  const body = new BodyMotion(skeleton(`render/models/${name}.glb`), movesOf(name));
  expect(body.has('cheer')).toBe(true);
  body.play('cheer', { blend: 150 });
  expect(body.clip.ms).toBeLessThan(3000);
});

it('what is struck is heard as it is struck: Mara twice on her anvil, Fern three times on the cart, and nothing else of theirs', () => {
  for (const [name, who, voice, blows, move = 'work'] of [['hub-smith', 'smith', 'anvilRing', 2], ['hub-mother', 'mother', 'malletKnock', 3], ['hub-healer', 'healer', 'clap', 9, 'cheer']]) {
    const heard = [], body = new BodyMotion(skeleton(`render/models/${name}.glb`), movesOf(name)), step = () => { const was = body.clip ? body.ms : -1; body.step(DT); soundOfWork(who, body, was, { x: 0, y: 0, z: 0 }); };
    useGameStore.setState({ playSpatialSound: (what) => heard.push(what) });
    body.play(move, { blend: 200 });
    const rounds = body.clip.loop ? 3 : 1;
    for (let ms = 0; ms < body.clip.ms * rounds - 1; ms += DT * 1000) step();
    expect(heard).toEqual(Array(blows * rounds).fill(voice));
    body.play('talk', { blend: 200 });
    for (let i = 0; i < 120; i++) step();
    expect(heard).toHaveLength(blows * rounds);
  }
});
