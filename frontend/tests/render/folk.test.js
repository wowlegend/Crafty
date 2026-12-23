// The six people of the Hearth and the road, by the files that ship: real bodies at a person's height, standing on the ground, with recorded
// moves; and Mara's hammer comes down on her anvil.
import { readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { makeFolkMind, stepFolk, WAVE_AGAIN_MS } from '../../src/render/folk.ts';
import { BodyMotion } from '../../src/motion/body.ts';
import { makeRecorded, stepRecorded } from '../../src/render/recorded.ts';
import { movesOf, skeleton } from './_bodies.js';
import { withoutPictures } from './_modelsFromDisk.js';

const FOLK = { 'hub-smith': 'work', 'hub-merchant': 'fidget', 'hub-guide': 'fidget', 'hub-healer': 'work', 'mob-settler-a': 'fidget', 'mob-settler-b': 'fidget' };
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
      if (!clip) { expect(y('head')).toBeGreaterThan(1.3); expect(y('head')).toBeLessThan(1.7); }
    }
  });

  it('waves as you come up, once, and goes about its own again when you have gone', () => {
    const { body, mind } = stand();
    let now = 0;
    const go = (s, met) => { const seen = new Set(); for (let i = 0; i < s * 60; i++) { now += DT * 1000; stepFolk(mind, body, { met, stops: true, standing: true }, now); if (body.clip) seen.add(body.clip.name); if (body.clip && body.done) body.play(null); body.step(DT); } return [...seen]; };
    expect(go(1, false)).toEqual([]);
    expect(go(4, true)).toEqual(['wave']);
    expect(go(20, false)).toEqual([FOLK[name]]);
    expect(go(4, true).filter((c) => c === 'wave'), 'so soon again').toEqual([]);
    go(WAVE_AGAIN_MS / 1000, false);
    expect(go(4, true)).toContain('wave');
  });
});

it.each(['mob-settler-a', 'mob-settler-b'])('%s gives when it is struck, and stays down when it falls', (name) => {
  const root = skeleton(`render/models/${name}.glb`), me = makeRecorded(root, movesOf(name)), v = new THREE.Vector3();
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
