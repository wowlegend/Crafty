// The hub NPCs' authored bodies (storybook-voxel V2; render/hubNpcModels.js, scripts/art/build-hub-npc.py): the model
// file is parsed by three's own GLTFLoader, as the game parses it, and its instance is stepped as HubNpcBody steps it.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  HUB_NPC_MODEL_URLS, hubNpcModelUrl, hubNpcModel, loadHubNpcModel, _resetHubNpcModels, makeHubNpcInstance, stepHubNpc,
  WALK_MPS,
} from '../../src/render/hubNpcModels.js';
import { HUB_NPCS, makeNpcEntity } from '../../src/world/npcSpawn.js';

const ROLES = ['smith', 'merchant', 'guide', 'healer'];
const fileOf = (role) => new URL(`../../src/render/models/hub-${role}.glb`, import.meta.url);
const SMITH = fileOf('smith');

function parse(file) {
  const bytes = readFileSync(file);
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return new Promise((resolve, reject) => new GLTFLoader().parse(ab, '', resolve, reject));
}

function skinnedMeshes(root) {
  const out = [];
  root.traverse((o) => { if (o.isSkinnedMesh) out.push(o); });
  return out;
}
const skinnedMesh = (root) => skinnedMeshes(root).find((m) => !m.name.endsWith('-face'));

const bone = (inst, name) => {
  let b = null;
  inst.root.traverse((o) => { if (!b && o.isBone && o.name === name) b = o; });
  return b;
};

describe.each(ROLES)('the %s model file', (role) => {
  const FILE = fileOf(role);
  it('is a skinned, painted, two-clip body within its budget', async () => {
    expect(statSync(FILE).size).toBeLessThan(320_000);
    const gltf = await parse(FILE);
    const mesh = skinnedMesh(gltf.scene);
    expect(mesh).toBeTruthy();
    const g = mesh.geometry;
    // Painted: the colour attribute carries the art, so the toon material draws it with vertexColors.
    expect(g.getAttribute('color')).toBeTruthy();
    const col = g.getAttribute('color');
    const tones = new Set();
    for (let i = 0; i < col.count; i += 7) tones.add(`${col.getX(i).toFixed(2)},${col.getY(i).toFixed(2)},${col.getZ(i).toFixed(2)}`);
    expect(tones.size).toBeGreaterThan(40);
    const verts = skinnedMeshes(gltf.scene).reduce((t, m) => t + m.geometry.getAttribute('position').count, 0);
    expect(verts).toBeLessThan(6000);
    expect(mesh.skeleton.bones.map((b) => b.name).sort()).toEqual(
      ['arm_L', 'arm_R', 'head', 'hips', 'leg_L', 'leg_R', 'root', 'spine'],
    );
    const clips = Object.fromEntries(gltf.animations.map((a) => [a.name, a]));
    expect(clips.idle?.duration).toBeCloseTo(4, 1);
    expect(clips.walk?.duration).toBeCloseTo(1, 1);
  });

  it('stands on its feet half a metre under its origin, 2 to 2.5 m tall, facing +Z', async () => {
    const gltf = await parse(FILE);
    const box = new THREE.Box3().setFromObject(gltf.scene);
    // The hub NPC stands at its ground + 0.5 (systems/SpawnerSystem.jsx).
    expect(box.min.y).toBeGreaterThan(-0.52);
    expect(box.min.y).toBeLessThan(-0.48);
    expect(box.max.y - box.min.y).toBeGreaterThan(2.0);
    expect(box.max.y - box.min.y).toBeLessThan(2.5);
    // The face is on +Z, where the box villager's eyes are: the eye paint (the darkest tone) sits in front.
    let darkZ = 0;
    let n = 0;
    for (const mesh of skinnedMeshes(gltf.scene)) {
      const pos = mesh.geometry.getAttribute('position');
      const col = mesh.geometry.getAttribute('color');
      for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) > 0.8 && col.getX(i) + col.getY(i) + col.getZ(i) < 0.08) { darkZ += pos.getZ(i); n++; }
      }
    }
    expect(n).toBeGreaterThan(0);
    expect(darkZ / n).toBeGreaterThan(0.25);
  });

  it('wears the ink outline on its body and not on its face paint, and both ride one skeleton', async () => {
    const inst = makeHubNpcInstance(await parse(FILE));
    const byName = Object.fromEntries(inst.meshes.map((m) => [m.mesh.name, m]));
    expect(byName[`hub-${role}`]?.outline).toBe(true);
    expect(byName[`hub-${role}-face`]?.outline).toBe(false);
    expect(byName[`hub-${role}-face`].mesh.skeleton.bones.map((b) => b.name)).toEqual(
      byName[`hub-${role}`].mesh.skeleton.bones.map((b) => b.name),
    );
    // The face paint sits on the head: every one of its vertices is skinned to the head or the spine (the buckle).
    const face = byName[`hub-${role}-face`].mesh;
    const names = face.skeleton.bones.map((b) => b.name);
    const si = face.geometry.getAttribute('skinIndex');
    const sw = face.geometry.getAttribute('skinWeight');
    for (let i = 0; i < si.count; i++) expect(['head', 'spine']).toContain(names[sw.getX(i) > 0.5 ? si.getX(i) : si.getY(i)]);
  });

  it('loops without a seam: each clip ends on the pose it starts on', async () => {
    const gltf = await parse(FILE);
    for (const clip of gltf.animations) {
      for (const track of clip.tracks) {
        const size = track.getValueSize();
        const v = track.values;
        const last = v.length - size;
        if (size === 4) {
          // q and -q are one rotation: compare by the angle between them.
          const dot = Math.abs(v[0] * v[last] + v[1] * v[last + 1] + v[2] * v[last + 2] + v[3] * v[last + 3]);
          expect(dot).toBeGreaterThan(1 - 1e-5);
        } else {
          for (let k = 0; k < size; k++) expect(Math.abs(v[k] - v[last + k])).toBeLessThan(1e-3);
        }
      }
    }
  });
});

describe('which NPCs draw a model', () => {
  it('every hub NPC does, each its own; a role with no model and a wild villager keep the box', () => {
    const at = (npc) => makeNpcEntity(npc, 1, 0);
    expect(HUB_NPCS.map((n) => n.role).sort()).toEqual([...ROLES].sort());
    expect(Object.keys(HUB_NPC_MODEL_URLS).sort()).toEqual([...ROLES].sort());
    const urls = HUB_NPCS.map((n) => hubNpcModelUrl(at(n)));
    for (const url of urls) expect(url).toBeTruthy();
    expect(new Set(urls).size).toBe(HUB_NPCS.length);
    expect(hubNpcModelUrl(at({ role: 'bard', name: 'Nobody', color: '#888888', glyph: '?' }))).toBeNull();
    expect(hubNpcModelUrl({ type: 'villager', role: 'smith' })).toBeNull();
    expect(hubNpcModelUrl(null)).toBeNull();
  });
});

describe('loading', () => {
  beforeEach(() => _resetHubNpcModels());

  it('loads a model once for every NPC that draws it', async () => {
    const load = vi.fn(async () => ({ scene: new THREE.Group(), animations: [] }));
    const [a, b] = await Promise.all([loadHubNpcModel('m.glb', load), loadHubNpcModel('m.glb', load)]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(hubNpcModel('m.glb')).toBe(a);
  });

  it('a failed load resolves to null and is not retried, so the box body stays', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const load = vi.fn(async () => { throw new Error('404'); });
    expect(await loadHubNpcModel('gone.glb', load)).toBeNull();
    expect(await loadHubNpcModel('gone.glb', load)).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
    expect(hubNpcModel('gone.glb')).toBeNull();
    warn.mockRestore();
  });
});

describe('an instance', () => {
  it('owns its bones: posing one NPC leaves another and the loaded model alone', async () => {
    const gltf = await parse(SMITH);
    const a = makeHubNpcInstance(gltf);
    const b = makeHubNpcInstance(gltf);
    expect(a.meshes[0].mesh.skeleton).not.toBe(b.meshes[0].mesh.skeleton);
    expect(bone(a, 'head')).not.toBe(bone(b, 'head'));
    const before = skinnedMesh(gltf.scene).skeleton.bones.find((x) => x.name === 'head').quaternion.clone();
    stepHubNpc(a, 1.0, 0);
    expect(bone(a, 'head').quaternion.angleTo(bone(b, 'head').quaternion)).toBeGreaterThan(0.01);
    expect(skinnedMesh(gltf.scene).skeleton.bones.find((x) => x.name === 'head').quaternion.equals(before)).toBe(true);
  });

  it('stands still and breathes; walking swings the legs, and standing again fades the walk out', async () => {
    const gltf = await parse(SMITH);
    const inst = makeHubNpcInstance(gltf);
    // The leg's turn from its rest pose (the bone points down, so its own rotation is not a swing).
    const rest = bone(inst, 'leg_L').quaternion.clone();
    const swing = () => bone(inst, 'leg_L').quaternion.angleTo(rest);
    let most = 0;
    for (let i = 0; i < 60; i++) { stepHubNpc(inst, 1 / 30, 0); most = Math.max(most, swing()); }
    expect(inst.walkWeight).toBe(0);
    expect(most).toBeLessThan(0.05);
    most = 0;
    for (let i = 0; i < 60; i++) { stepHubNpc(inst, 1 / 30, WALK_MPS); most = Math.max(most, swing()); }
    expect(inst.walkWeight).toBeGreaterThan(0.99);
    expect(most).toBeGreaterThan(0.3);
    for (let i = 0; i < 60; i++) stepHubNpc(inst, 1 / 30, 0);
    expect(inst.walkWeight).toBe(0);
    // A frozen world (dt 0) holds the pose and the blend.
    const q = bone(inst, 'head').quaternion.clone();
    stepHubNpc(inst, 0, WALK_MPS);
    expect(bone(inst, 'head').quaternion.angleTo(q)).toBeLessThan(1e-6);
    expect(inst.walkWeight).toBe(0);
  });
});
