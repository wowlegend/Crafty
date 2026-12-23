// What the player's hands are and hold (render/heldItems.js, render/handModel.jsx): the files carry what the game asks of them.
import { readdirSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { modelsFromDisk } from './_modelsFromDisk.js';
import { BLADES, WAND, heldBlade } from '../../src/render/heldItems.js';
import { CRATE_WEAPONS } from '../../src/game/weapons.js';
import { heldParts, makeHeldSky, stirHeld } from '../../src/render/heldLook.js';
import { sampleMood } from '../../src/render/mood.js';
import { loadHeldModel, makeHand } from '../../src/render/handModel.jsx';
import { makeSway, stepSway } from '../../src/render/handSway.js';
import { itemPicture } from '../../src/ui/panels/itemPictures.ts';
import { WebGLEnvironments } from 'three/src/renderers/webgl/WebGLEnvironments.js';
import { PMREMGenerator } from 'three/src/extras/PMREMGenerator.js';

modelsFromDisk();
const load = loadHeldModel;
const box = (gltf) => {
  const b = new THREE.Box3();
  gltf.scene.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox); } });
  return b;
};

// The ones with a file of their own; the rest borrow a sword until theirs comes.
const ARMS = CRATE_WEAPONS.map((w) => [w.name, heldBlade(w.name)]).filter(([, b]) => /arm-/.test(b.model));

describe('what the hand holds', () => {
  it.each([...Object.entries(BLADES), ...ARMS])('%s is gripped at its origin, and its trail runs from its guard to its point', async (name, b) => {
    const { min, max } = box(await load(b.model));
    expect(min.y, 'no grip below the hand').toBeLessThan(-0.05);
    expect(Math.abs(max.y - b.edge[1]), `the trail ends at ${b.edge[1]}, the point is at ${max.y.toFixed(2)}`).toBeLessThan(0.05);
    expect(b.edge[0]).toBeGreaterThan(0.05);
    expect(heldBlade(name)).toBe(b);
  });

  it('a sword of ice keeps its pieces adrift by the blade, and a sword of coal breathes', async () => {
    const ice = heldParts(await load(heldBlade('Everfrost').model));
    expect(ice.drift.length).toBeGreaterThan(4);
    const meshes = ice.parts.map(() => new THREE.Object3D());
    const far = ice.parts.map(() => 0);
    for (let t = 0; t < 30; t += 0.25) {
      stirHeld(ice, meshes, t);
      ice.parts.forEach((p, i) => { if (ice.drift.includes(p.node)) far[i] = Math.max(far[i], meshes[i].position.distanceTo(new THREE.Vector3(...ice.at[p.node]))); });
    }
    const loose = ice.parts.map((p, i) => [p, far[i]]).filter(([p]) => ice.drift.includes(p.node));
    expect(Math.min(...loose.map(([, d]) => d))).toBeGreaterThan(0.001);
    expect(Math.max(...loose.map(([, d]) => d))).toBeLessThan(0.012);
    expect(heldParts(await load(heldBlade('Emberbrand').model)).alive).toBe(true);
  });

  it('the wand holds its gem inside its claw', async () => {
    const { max } = box(await load(WAND.model));
    expect(WAND.gem[1] + WAND.gemRadius).toBeLessThan(max.y);
  });
});

describe('what the bag shows', () => {
  // A missing picture falls back to a plain glyph with nothing said.
  it('has a picture of every weapon there is a model for, by the name the bag gives it', () => {
    const arms = readdirSync(new URL('../../src/render/models', import.meta.url)).filter((f) => /^arm-.*\.glb$/.test(f)).map((f) => f.slice(4, -4));
    expect(arms.length).toBeGreaterThan(15);
    for (const slug of arms) expect(itemPicture(slug.replaceAll('-', ' ')), slug).toBeTruthy();
    for (const name of [...Object.keys(BLADES), "Watchman's Pike", 'Giant Everfrost', 'Weapon Crate', 'sword']) expect(itemPicture(name), name).toBeTruthy();
    expect(itemPicture('stone')).toBe(null); // a block draws its own
  });
});

describe('the sky that metal mirrors', () => {
  const at = (sky, x, y) => { const { data, width } = sky.texture.image; return [0, 1, 2].map((i) => THREE.DataUtils.fromHalfFloat(data[(y * width + x) * 4 + i])); };
  it('is bright at noon and dim at midnight, sky over land, and is repainted only when it has changed', () => {
    const sky = makeHeldSky();
    const top = (s) => at(s, 10, s.texture.image.height - 4).reduce((a, b) => a + b);
    expect(sky.paint(sampleMood(0, 0.25))).toBe(true);
    const noon = top(sky);
    expect(noon).toBeGreaterThan(at(sky, 10, 4).reduce((a, b) => a + b));
    expect(sky.paint(sampleMood(0, 0.25))).toBe(false);
    expect(sky.paint(sampleMood(0, 0.75))).toBe(true);
    expect(top(sky)).toBeLessThan(noon * 0.6);
  });

  it('is filtered anew by the WebGL renderer each time it is repainted, so a blade does not mirror noon at midnight', () => {
    // three's own cache of filtered pictures; the filter itself needs a GPU, so it stands in for one.
    const filtered = [];
    const environments = new WebGLEnvironments({});
    const sky = makeHeldSky();
    const mirrored = () => environments.get(sky.texture, true);
    const filter = vi.spyOn(PMREMGenerator.prototype, 'fromEquirectangular').mockImplementation(() => { const target = { texture: {}, dispose() { this.gone = true; } }; filtered.push(target); return target; });
    sky.paint(sampleMood(0, 0.25));
    const noon = mirrored();
    expect(mirrored(), 'filtered again with nothing repainted').toBe(noon);
    sky.paint(sampleMood(0, 0.75));
    expect(mirrored()).not.toBe(noon);
    expect(filtered.map((t) => !!t.gone), 'the old one stays on the GPU').toEqual([true, false]);
    filter.mockRestore();
  });

  it('is repainted in play a few rows a frame, from the frame it began with, and changes only when it is whole', () => {
    const whole = makeHeldSky(), bit = makeHeldSky();
    let clock = 0;
    const now = vi.spyOn(performance, 'now').mockImplementation(() => clock);
    for (const sky of [whole, bit]) sky.paint(sampleMood(0, 0.25));
    expect(whole.paint(sampleMood(0, 0.4)), 'WebGL filters it in a hundred draws: not again so soon').toBe(false);
    clock += 120000;
    whole.paint(sampleMood(0, 0.4));
    const { version } = bit.texture;
    const done = [0.4, 0.5, 0.6, 0.7].map((t) => bit.paint(sampleMood(0, t), 16));
    expect(done).toEqual([false, false, false, true]);
    expect(bit.texture.version).toBe(version + 1);
    expect(bit.texture.image.data).toEqual(whole.texture.image.data);
    now.mockRestore();
  });
});

describe('the hands', () => {
  it.each(['warden-right', 'warden-left', 'wayfinder-right', 'wayfinder-left', 'spellblade-right', 'spellblade-left'])('the %s hand has the grips and gestures the game plays, and its fingers close', async (side) => {
    const hand = makeHand(await load(`/src/render/models/hand-${side}.glb`));
    expect(Object.keys(hand.grips).sort()).toEqual(['grip', 'hold', 'rest']);
    expect(Object.keys(hand.gestures).sort()).toEqual(['cast', 'punch', 'reach']);
    const finger = hand.root.getObjectByName('index1');
    for (let i = 0; i < 90; i++) hand.step(1 / 60, 'rest');
    const open = finger.quaternion.clone();
    for (let i = 0; i < 90; i++) hand.step(1 / 60, 'grip');
    expect(finger.quaternion.angleTo(open)).toBeGreaterThan(0.2);
  });
});

describe('the hands\' sway', () => {
  const walk = (s, n, v, yawRate = 0, amount = 1) => { let p = { x: 0, y: 0, z: 0 }, yaw = 0, most = 0; for (let i = 0; i < n; i++) { p = { x: p.x + v / 60, y: 0, z: 0 }; yaw += yawRate / 60; const o = stepSway(s, 1 / 60, yaw, 0, p, amount); most = Math.max(most, Math.hypot(o.x, o.y)); } return most; };
  it('trails a turn, bobs with a walk, only breathes at rest, and is nothing with motion turned down', () => {
    const still = walk(makeSway(), 120, 0);
    expect(still).toBeLessThan(0.006);
    expect(walk(makeSway(), 120, 5)).toBeGreaterThan(still * 2);
    expect(walk(makeSway(), 120, 0, 3)).toBeGreaterThan(0.04);
    expect(walk(makeSway(), 120, 5, 3, 0)).toBe(0);
  });
  it('a jump of the camera (a respawn) does not throw the hands', () => {
    const s = makeSway();
    stepSway(s, 1 / 60, 0, 0, { x: 0, y: 0, z: 0 });
    const o = stepSway(s, 1 / 60, 0, 0, { x: 400, y: 90, z: 0 });
    expect(Math.hypot(o.x, o.y)).toBeLessThan(0.01);
  });
});
