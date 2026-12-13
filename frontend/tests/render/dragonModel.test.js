// The Shadow Dragon's authored body (render/models/boss-dragon.glb, built by scripts/art/build-dragon.py): the file is
// parsed by three's own GLTFLoader, as the game parses it, and each clip is played on an AnimationMixer and read back
// as where its bones stand in the world, so a pose is checked by what it shows, not by its keyframe numbers.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const FILE = new URL('../../src/render/models/boss-dragon.glb', import.meta.url);
const BONES = [
  'root', 'hips', 'chest', 'neck1', 'neck2', 'head', 'jaw', 'tail1', 'tail2', 'tail3',
  'wing_L', 'wingtip_L', 'wing_R', 'wingtip_R', 'foreleg_L', 'foreleg_R', 'hindleg_L', 'hindleg_R',
];
// Each clip and its length in seconds: the loops the body moves in, and the held poses a fight scrubs through.
const CLIPS = {
  idle: 4, walk: 1, glide: 2, flap: 1, hover: 20 / 24,
  windup_bite: 0.5, bite: 1 / 3, windup_breath: 0.75, breath: 0.5, roar: 0.75, hit: 0.25, stagger: 1, death: 1.5,
};
const LOOPS = ['idle', 'walk', 'glide', 'flap', 'hover'];

function parse() {
  const bytes = readFileSync(FILE);
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return new Promise((resolve, reject) => new GLTFLoader().parse(ab, '', resolve, reject));
}

let gltf;
let bones;
let mixer;
beforeAll(async () => {
  gltf = await parse();
  bones = {};
  gltf.scene.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  mixer = new THREE.AnimationMixer(gltf.scene);
});

const skinned = () => {
  const out = [];
  gltf.scene.traverse((o) => { if (o.isSkinnedMesh) out.push(o); });
  return out;
};

// The body as `clip` holds it `t` seconds in, read at once (the mixer moves the same bones for the next pose): where
// each bone stands, where each wing ends (the wingtip bone's own length out along it), how far the jaw hangs open.
function pose(clip, t) {
  mixer.stopAllAction();
  mixer.clipAction(gltf.animations.find((a) => a.name === clip)).reset().play();
  mixer.setTime(t);
  gltf.scene.updateMatrixWorld(true);
  const where = Object.fromEntries(BONES.map((n) => [n, new THREE.Vector3().setFromMatrixPosition(bones[n].matrixWorld)]));
  const ends = Object.fromEntries(['L', 'R'].map((s) => [s, bones[`wingtip_${s}`].localToWorld(new THREE.Vector3(0, 2.5, 0))]));
  const q = (n) => bones[n].getWorldQuaternion(new THREE.Quaternion());
  const jaw = THREE.MathUtils.radToDeg(2 * Math.acos(Math.min(1, Math.abs(q('jaw').dot(q('head'))))));
  return { at: (name) => where[name], tip: (side) => ends[side], jawDeg: () => jaw };
}

describe('the Shadow Dragon model file', () => {
  it('is a painted, quantized, skinned body within its budget, on the rig the fight drives', () => {
    expect(statSync(FILE).size).toBeLessThan(400_000);
    const meshes = skinned();
    expect(meshes.map((m) => m.name).sort()).toEqual(['boss-dragon', 'boss-dragon-face', 'boss-dragon-glow']);
    expect(meshes.reduce((t, m) => t + m.geometry.getAttribute('position').count, 0)).toBeLessThan(6000);
    const body = meshes.find((m) => m.name === 'boss-dragon');
    const col = body.geometry.getAttribute('color');
    const tones = new Set();
    for (let i = 0; i < col.count; i += 7) tones.add(`${col.getX(i).toFixed(2)},${col.getY(i).toFixed(2)},${col.getZ(i).toFixed(2)}`);
    expect(tones.size).toBeGreaterThan(40);
    for (const m of meshes) {
      expect(m.geometry.getAttribute('color').array, m.name).toBeInstanceOf(Uint8Array);
      expect(m.geometry.getAttribute('skinWeight').array, m.name).toBeInstanceOf(Uint8Array);
      expect(m.skeleton.bones.map((b) => b.name).sort()).toEqual([...BONES].sort());
    }
  });

  it('carries every clip at its length, and each loop ends on the pose it starts on', () => {
    const byName = Object.fromEntries(gltf.animations.map((a) => [a.name, a]));
    expect(Object.keys(byName).sort()).toEqual(Object.keys(CLIPS).sort());
    for (const [name, seconds] of Object.entries(CLIPS)) expect(byName[name].duration, name).toBeCloseTo(seconds, 2);
    for (const name of LOOPS) {
      for (const track of byName[name].tracks) {
        const size = track.getValueSize();
        const v = track.values;
        const last = v.length - size;
        if (size === 4) {
          const dot = Math.abs(v[0] * v[last] + v[1] * v[last + 1] + v[2] * v[last + 2] + v[3] * v[last + 3]);
          expect(dot, `${name} ${track.name}`).toBeGreaterThan(1 - 1e-5);
        } else {
          for (let k = 0; k < size; k++) expect(Math.abs(v[k] - v[last + k]), `${name} ${track.name}`).toBeLessThan(1e-3);
        }
      }
    }
  });

  it('stands on its claws where the box dragon stood, facing +Z, its wings folded', () => {
    // BossEntity sets the body's origin LANDED_Y (0.8 m) over the ground, so the claws reach 0.8 m under it.
    const box = new THREE.Box3().setFromObject(gltf.scene);
    expect(box.min.y).toBeGreaterThan(-0.86);
    expect(box.min.y).toBeLessThan(-0.78);
    const p = pose('idle', 0);
    expect(p.at('head').z).toBeGreaterThan(2);
    expect(p.at('tail3').z).toBeLessThan(-3);
    // Folded: the wing's far end comes back down along the body, not out to the side.
    expect(Math.abs(p.tip('L').x)).toBeLessThan(2.5);
    expect(p.tip('L').z).toBeGreaterThan(-1);
  });

  it('spreads its wings wide to glide, and beats them from high to low in its flap', () => {
    const glide = pose('glide', 0);
    expect(glide.tip('L').x).toBeGreaterThan(4.5);
    expect(glide.tip('R').x).toBeLessThan(-4.5);
    const up = pose('flap', 0).tip('L').y;
    const down = pose('flap', 0.5).tip('L').y;
    expect(up - down).toBeGreaterThan(3);
  });

  it('rears up to hover, its tail hanging under it', () => {
    const rest = pose('idle', 0);
    const hover = pose('hover', 0);
    expect(hover.at('head').y - rest.at('head').y).toBeGreaterThan(0.5);
    expect(hover.at('tail3').y).toBeLessThan(rest.at('tail3').y - 1.5);
  });

  it('draws its head back to wind up a bite and snaps it down and forward to bite', () => {
    const coiled = pose('windup_bite', 0.49).at('head');
    const bite = pose('bite', 0.125).at('head');
    expect(coiled.y - bite.y).toBeGreaterThan(1);
    expect(bite.z - coiled.z).toBeGreaterThan(1);
  });

  it('roars and breathes with its jaw open, and keeps it shut at rest', () => {
    expect(pose('idle', 0).jawDeg()).toBeLessThan(12);
    expect(pose('roar', 0.33).jawDeg()).toBeGreaterThan(40);
    expect(pose('breath', 0.2).jawDeg()).toBeGreaterThan(35);
  });

  it('sags when staggered, and comes down on the ground to die', () => {
    const rest = pose('idle', 0);
    expect(pose('stagger', 0.5).at('head').y).toBeLessThan(rest.at('head').y - 1);
    const dead = pose('death', 1.49);
    expect(dead.at('hips').y).toBeLessThan(rest.at('hips').y - 0.4);
    expect(dead.at('head').y).toBeLessThan(1);
  });
});
