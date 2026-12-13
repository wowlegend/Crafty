// The authored character bodies (storybook-voxel V2; render/characterModels.js, scripts/art/build-character.py): each
// model file is parsed by three's own GLTFLoader, as the game parses it, and its instance is stepped as CharacterBody
// steps it.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  HUB_NPC_MODEL_URLS, MOB_MODEL_URLS, characterModelUrl, characterModel, loadCharacterModel, _resetCharacterModels,
} from '../../src/render/characterModels.js';
import {
  combatPose, HIT_MS, makeCharacterInstance, stepCharacter, WALK_MPS,
} from '../../src/render/characterInstance.js';
import { WINDUP_MS } from '../../src/game/attackTelegraph.js';
import { DEATH_DISSOLVE_MS } from '../../src/game/deathFx.js';
import { HUB_NPCS, makeNpcEntity } from '../../src/world/npcSpawn.js';
import { mobEntity } from '../../src/game/mobTypes.js';

const ROLES = ['smith', 'merchant', 'guide', 'healer'];
const fileOf = (name) => new URL(`../../src/render/models/${name}.glb`, import.meta.url);
const SMITH = fileOf('hub-smith');
// Each model: where its kind stands (a hub NPC at its ground + 0.5, systems/SpawnerSystem.jsx; a box mob's feet are
// 0.6 under its origin, render/MobModel.jsx) and how tall it is (the Bonepicker fills the skeleton box's 2.7 m).
const MODELS = [
  ...ROLES.map((role) => ({ name: `hub-${role}`, foot: -0.5, tall: [2.0, 2.5] })),
  { name: 'mob-bonepicker', foot: -0.6, tall: [2.5, 3.0], glow: true, fights: true },
  { name: 'mob-emberhusk', foot: -0.6, tall: [2.4, 3.0], glow: true, fights: true },
  { name: 'mob-husk', foot: -0.6, tall: [2.2, 2.6], glow: true, fights: true },
  // The Moss Brute looms half again the Bonepicker's height, as the box brute's 2 m body and head do.
  { name: 'mob-mossbrute', foot: -0.6, tall: [3.0, 3.6], glow: true, fights: true },
  // The Ox stands on four legs at the box ox's size: a 1.0 m body on 0.6 m legs, its horns above.
  { name: 'mob-ox', foot: -0.6, tall: [1.7, 2.2] },
  // The Boar is the Ox's build a fifth smaller, at the box pig's size; the Duskhound stands on long legs, ears up.
  { name: 'mob-boar', foot: -0.6, tall: [1.3, 1.7] },
  { name: 'mob-duskhound', foot: -0.6, tall: [1.8, 2.2], glow: true, fights: true },
];
const BONEPICKER = fileOf('mob-bonepicker');
// The clips a fighter carries, and each one's length in seconds.
const COMBAT = { windup: 0.5, strike: 1 / 3, hit: 0.25, death: 0.5 };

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

describe.each(MODELS)('the $name model file', ({ name, foot, tall, glow, fights }) => {
  const FILE = fileOf(name);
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
    // A fighter also carries its combat clips; the hub folk carry none.
    for (const [clip, seconds] of Object.entries(COMBAT)) {
      if (fights) expect(clips[clip]?.duration, clip).toBeCloseTo(seconds, 1);
      else expect(clips[clip], clip).toBeUndefined();
    }
  });

  it('ships quantized: normals, colour and skin weights as normalized integers, positions as floats', async () => {
    // KHR_mesh_quantization, as build-character.py writes it: a third smaller, read by three's own loader. Positions
    // stay float because quantized ones are rescaled through the bind matrices, which would scale the ink outline too.
    expect(statSync(FILE).size).toBeLessThan(200_000);
    for (const mesh of skinnedMeshes((await parse(FILE)).scene)) {
      const g = mesh.geometry;
      expect(g.getAttribute('position').array).toBeInstanceOf(Float32Array);
      for (const [attr, type] of [['normal', Int8Array], ['color', Uint8Array], ['skinWeight', Uint8Array]]) {
        expect(g.getAttribute(attr).array, `${mesh.name} ${attr}`).toBeInstanceOf(type);
        expect(g.getAttribute(attr).normalized, `${mesh.name} ${attr}`).toBe(true);
      }
    }
  });

  it('stands on its feet where its kind stands, as tall as its kind, facing +Z', async () => {
    const gltf = await parse(FILE);
    const box = new THREE.Box3().setFromObject(gltf.scene);
    expect(box.min.y).toBeGreaterThan(foot - 0.02);
    expect(box.min.y).toBeLessThan(foot + 0.02);
    expect(box.max.y - box.min.y).toBeGreaterThan(tall[0]);
    expect(box.max.y - box.min.y).toBeLessThan(tall[1]);
    // The face is on +Z, where the box villager's eyes are: the eye paint (the darkest tone) in its upper half sits in
    // front (below that a four-legged body has dark hooves under it, front and back).
    let darkZ = 0;
    let n = 0;
    for (const mesh of skinnedMeshes(gltf.scene)) {
      const pos = mesh.geometry.getAttribute('position');
      const col = mesh.geometry.getAttribute('color');
      for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) > (box.min.y + box.max.y) / 2 && col.getX(i) + col.getY(i) + col.getZ(i) < 0.08) { darkZ += pos.getZ(i); n++; }
      }
    }
    expect(n).toBeGreaterThan(0);
    expect(darkZ / n).toBeGreaterThan(0.25);
  });

  it('wears the ink outline on its body and not on its face paint or glow, and all ride one skeleton', async () => {
    const inst = makeCharacterInstance(await parse(FILE));
    const byName = Object.fromEntries(inst.meshes.map((m) => [m.mesh.name, m]));
    expect(byName[name]?.outline).toBe(true);
    expect(byName[`${name}-face`]?.outline).toBe(false);
    expect(byName[`${name}-face`].mesh.skeleton.bones.map((b) => b.name)).toEqual(
      byName[name].mesh.skeleton.bones.map((b) => b.name),
    );
    // A hostile's glowing eyes are their own unlit part, in front of its face; a hub NPC has none. The glow may hold
    // more than the eyes (the Ember Husk's heart burns in its chest), so the eyes are read as the glow on the head bone.
    expect(inst.meshes.filter((m) => m.part === 'glow').map((m) => m.mesh.name)).toEqual(glow ? [`${name}-glow`] : []);
    if (glow) {
      const g = byName[`${name}-glow`];
      expect(g.outline).toBe(false);
      const pos = g.mesh.geometry.getAttribute('position');
      const gi = g.mesh.geometry.getAttribute('skinIndex');
      const gw = g.mesh.geometry.getAttribute('skinWeight');
      const head = g.mesh.skeleton.bones.findIndex((b) => b.name === 'head');
      let eyes = 0, z = 0;
      for (let i = 0; i < pos.count; i++) {
        if ((gw.getX(i) > 0.5 ? gi.getX(i) : gi.getY(i)) === head) eyes += 1; // it turns with the head
        z += pos.getZ(i);
      }
      expect(eyes / pos.count, 'the glow on the head, the eyes').toBeGreaterThan(0.3);
      expect(z / pos.count).toBeGreaterThan(0.3); // on its front
    }
    // The face paint sits on the head: every one of its vertices is skinned to the head or the spine (the buckle).
    const face = byName[`${name}-face`].mesh;
    const names = face.skeleton.bones.map((b) => b.name);
    const si = face.geometry.getAttribute('skinIndex');
    const sw = face.geometry.getAttribute('skinWeight');
    for (let i = 0; i < si.count; i++) expect(['head', 'spine']).toContain(names[sw.getX(i) > 0.5 ? si.getX(i) : si.getY(i)]);
  });

  it('loops without a seam: each looping clip ends on the pose it starts on', async () => {
    const gltf = await parse(FILE);
    // idle and walk loop; a combat clip plays once (a windup ends coiled, a death on the ground).
    for (const clip of gltf.animations.filter((a) => a.name === 'idle' || a.name === 'walk')) {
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

describe('which characters draw a model', () => {
  it('every hub NPC does, each its own; a role with no model and a wild villager keep the box', () => {
    const at = (npc) => makeNpcEntity(npc, 1, 0);
    expect(HUB_NPCS.map((n) => n.role).sort()).toEqual([...ROLES].sort());
    expect(Object.keys(HUB_NPC_MODEL_URLS).sort()).toEqual([...ROLES].sort());
    const urls = HUB_NPCS.map((n) => characterModelUrl(at(n)));
    for (const url of urls) expect(url).toBeTruthy();
    expect(new Set(urls).size).toBe(HUB_NPCS.length);
    expect(characterModelUrl(at({ role: 'bard', name: 'Nobody', color: '#888888', glyph: '?' }))).toBeNull();
    expect(characterModelUrl({ type: 'villager', role: 'smith' })).toBeNull();
    expect(characterModelUrl(null)).toBeNull();
  });

  it('a wild mob of a type with a model draws it; a bound one, a hybrid and a mob type with no model keep the box', () => {
    expect(Object.keys(MOB_MODEL_URLS)).toEqual(['skeleton', 'zombie', 'emberhusk', 'moss_brute', 'duskhound', 'cow', 'pig']);
    const at = (type, extra = {}) => ({ ...mobEntity(type, 1, new THREE.Vector3()), ...extra });
    expect(characterModelUrl(at('skeleton'))).toBe(MOB_MODEL_URLS.skeleton);
    expect(characterModelUrl(at('skeleton', { elite: 'ember' }))).toBe(MOB_MODEL_URLS.skeleton);
    expect(characterModelUrl(at('skeleton', { isAlly: true }))).toBeNull();
    expect(characterModelUrl(at('skeleton', { bodySize: [1, 1, 1] }))).toBeNull();
    // A hybrid carries its own body size and gait; the Duskhound's own gait (game/mobTypes.js) is no hybrid's.
    expect(characterModelUrl(at('skeleton', { bodySize: [1.5, 1.3, 1.9], legMode: 'quad' }))).toBeNull();
    expect(at('duskhound').legMode).toBe('quad');
    expect(characterModelUrl(at('duskhound'))).toBe(MOB_MODEL_URLS.duskhound);
    expect(characterModelUrl(at('emberhusk'))).toBe(MOB_MODEL_URLS.emberhusk);
    expect(MOB_MODEL_URLS.emberhusk).not.toBe(MOB_MODEL_URLS.skeleton);
    expect(characterModelUrl(at('cow'))).toBe(MOB_MODEL_URLS.cow);
    expect(characterModelUrl(at('pig'))).toBe(MOB_MODEL_URLS.pig);
    expect(new Set(Object.values(MOB_MODEL_URLS)).size).toBe(7);
    expect(characterModelUrl(at('spider'))).toBeNull();
    expect(characterModelUrl(at('emberhusk', { isAlly: true }))).toBeNull();
    expect(characterModelUrl(at('zombie'))).toBe(MOB_MODEL_URLS.zombie);
    expect(characterModelUrl(at('skitterling'))).toBeNull();
    expect(characterModelUrl(at('villager'))).toBeNull();
  });
});

describe('loading', () => {
  beforeEach(() => _resetCharacterModels());

  it('loads a model once for every NPC that draws it', async () => {
    const load = vi.fn(async () => ({ scene: new THREE.Group(), animations: [] }));
    const [a, b] = await Promise.all([loadCharacterModel('m.glb', load), loadCharacterModel('m.glb', load)]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(characterModel('m.glb')).toBe(a);
  });

  it('a failed load resolves to null and is not retried, so the box body stays', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const load = vi.fn(async () => { throw new Error('404'); });
    expect(await loadCharacterModel('gone.glb', load)).toBeNull();
    expect(await loadCharacterModel('gone.glb', load)).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
    expect(characterModel('gone.glb')).toBeNull();
    warn.mockRestore();
  });
});

describe('an instance', () => {
  it('owns its bones: posing one NPC leaves another and the loaded model alone', async () => {
    const gltf = await parse(SMITH);
    const a = makeCharacterInstance(gltf);
    const b = makeCharacterInstance(gltf);
    expect(a.meshes[0].mesh.skeleton).not.toBe(b.meshes[0].mesh.skeleton);
    expect(bone(a, 'head')).not.toBe(bone(b, 'head'));
    const before = skinnedMesh(gltf.scene).skeleton.bones.find((x) => x.name === 'head').quaternion.clone();
    stepCharacter(a, 1.0, 0);
    expect(bone(a, 'head').quaternion.angleTo(bone(b, 'head').quaternion)).toBeGreaterThan(0.01);
    expect(skinnedMesh(gltf.scene).skeleton.bones.find((x) => x.name === 'head').quaternion.equals(before)).toBe(true);
  });

  it('stands still and breathes; walking swings the legs, and standing again fades the walk out', async () => {
    const gltf = await parse(SMITH);
    const inst = makeCharacterInstance(gltf);
    // The leg's turn from its rest pose (the bone points down, so its own rotation is not a swing).
    const rest = bone(inst, 'leg_L').quaternion.clone();
    const swing = () => bone(inst, 'leg_L').quaternion.angleTo(rest);
    let most = 0;
    for (let i = 0; i < 60; i++) { stepCharacter(inst, 1 / 30, 0); most = Math.max(most, swing()); }
    expect(inst.walkWeight).toBe(0);
    expect(most).toBeLessThan(0.05);
    most = 0;
    for (let i = 0; i < 60; i++) { stepCharacter(inst, 1 / 30, WALK_MPS); most = Math.max(most, swing()); }
    expect(inst.walkWeight).toBeGreaterThan(0.99);
    expect(most).toBeGreaterThan(0.3);
    for (let i = 0; i < 60; i++) stepCharacter(inst, 1 / 30, 0);
    expect(inst.walkWeight).toBe(0);
    // A frozen world (dt 0) holds the pose and the blend.
    const q = bone(inst, 'head').quaternion.clone();
    stepCharacter(inst, 0, WALK_MPS);
    expect(bone(inst, 'head').quaternion.angleTo(q)).toBeLessThan(1e-6);
    expect(inst.walkWeight).toBe(0);
  });
});

describe('a fight on the Bonepicker', () => {
  const out = { clip: '', t: 0 };
  const pose = (e, now = 10_000, wnow = 50_000, strikeMs = 333) => {
    const p = combatPose(e, now, wnow, strikeMs, out);
    return p && { clip: p.clip, t: +p.t.toFixed(3) };
  };

  it('takes its clip from the stamps the mob render reads: death, then a hit, then the windup, then the strike', () => {
    expect(pose(null)).toBe(null);
    expect(pose({})).toBe(null);
    // The windup runs on the world clock; halfway through it the clip is halfway.
    expect(pose({ windupUntil: 50_000 + WINDUP_MS / 2 })).toEqual({ clip: 'windup', t: 0.5 });
    // The worker stamps lastAttackTime as it strikes: the strike clip plays for its length after that.
    expect(pose({ lastAttackTime: 50_000 - 100 })).toEqual({ clip: 'strike', t: 0.3 });
    expect(pose({ lastAttackTime: 50_000 - 400 })).toBe(null);
    // A model with no strike clip strikes with its whole body only (render/MobModel.jsx).
    expect(pose({ lastAttackTime: 50_000 - 100 }, 10_000, 50_000, 0)).toBe(null);
    // A hit, on the wall clock, wins over the windup it lands in.
    expect(pose({ lastHit: 10_000 - HIT_MS / 4, windupUntil: 50_100 })).toEqual({ clip: 'hit', t: 0.25 });
    expect(pose({ lastHit: 10_000 - HIT_MS, windupUntil: 50_100 }).clip).toBe('windup');
    // Dying wins over everything, across the dissolve.
    expect(pose({ dyingUntil: 10_000 + DEATH_DISSOLVE_MS / 4, lastHit: 9_990 })).toEqual({ clip: 'death', t: 0.75 });
  });

  it('raises the pick over its shoulder as the windup runs, brings it down in the strike, and folds up as it dies', async () => {
    const gltf = await parse(BONEPICKER);
    const inst = makeCharacterInstance(gltf);
    for (let i = 0; i < 10; i++) stepCharacter(inst, 1 / 30, 0);
    const idleArm = bone(inst, 'arm_R').quaternion.clone();
    const idleHips = bone(inst, 'hips').position.y;
    const arm = () => bone(inst, 'arm_R').quaternion.angleTo(idleArm);
    // The pick arm's bone hangs down; the windup turns it back and up past the horizontal (about 2.9 radians).
    stepCharacter(inst, 1 / 30, 0, { clip: 'windup', t: 0.05 });
    expect(arm()).toBeLessThan(0.4);
    stepCharacter(inst, 1 / 30, 0, { clip: 'windup', t: 1 });
    expect(arm()).toBeGreaterThan(2.5);
    // A third of the way through the strike the pick is down in front: the arm turned forward of where it hung.
    stepCharacter(inst, 1 / 30, 0, { clip: 'strike', t: 0.375 });
    expect(arm()).toBeGreaterThan(1.0);
    expect(arm()).toBeLessThan(2.0);
    // The death drops the hips by a good part of the leg.
    stepCharacter(inst, 1 / 30, 0, { clip: 'death', t: 1 });
    expect(idleHips - bone(inst, 'hips').position.y).toBeGreaterThan(0.3);
    // The fight over, idle holds again.
    stepCharacter(inst, 1 / 30, 0, null);
    expect(arm()).toBeLessThan(0.2);
    expect(Math.abs(bone(inst, 'hips').position.y - idleHips)).toBeLessThan(0.05);
  });

  it('a model with no combat clips ignores a fight pose and keeps breathing', async () => {
    const inst = makeCharacterInstance(await parse(SMITH));
    expect(Object.keys(inst.combat)).toEqual([]);
    expect(inst.strikeMs).toBe(0);
    stepCharacter(inst, 1 / 30, 0, { clip: 'windup', t: 1 });
    expect(inst.idle.getEffectiveWeight()).toBe(1);
  });
});

describe('the Ox on four legs', () => {
  const OX = fileOf('mob-ox');
  // Where a bone points at its current pose: a point half a metre along its own axis, in the model's frame.
  const along = (inst, name) => {
    inst.root.updateMatrixWorld(true);
    return bone(inst, name).localToWorld(new THREE.Vector3(0, 0.5, 0));
  };
  const at = (inst, action, t) => {
    for (const a of [inst.idle, inst.walk]) a.setEffectiveWeight(a === action ? 1 : 0);
    action.time = t;
    inst.mixer.update(0);
  };

  it('trots: each foreleg swings with the hind leg across from it and against its pair', async () => {
    const inst = makeCharacterInstance(await parse(OX));
    const t = inst.walk.getClip().duration / 4; // a quarter stride, the swing at its widest
    at(inst, inst.walk, t);
    // Each foot's reach along +Z (its front): forward is positive.
    const [aL, aR, lL, lR] = ['arm_L', 'arm_R', 'leg_L', 'leg_R'].map((b) => along(inst, b).z - (b.startsWith('arm') ? 0.42 : -0.58));
    expect(Math.abs(aL - aR), 'the forelegs swing apart').toBeGreaterThan(0.2);
    expect(Math.sign(aL - aR)).toBe(Math.sign(lR - lL));
  });

  it('grazes: halfway through its idle the head is down at the grass, and up again at the loop\'s ends', async () => {
    const inst = makeCharacterInstance(await parse(OX));
    const d = inst.idle.getClip().duration;
    at(inst, inst.idle, 0);
    const up = along(inst, 'head').y;
    at(inst, inst.idle, d / 2);
    const down = along(inst, 'head').y;
    expect(up - down, 'the muzzle drops as it grazes').toBeGreaterThan(0.15);
  });
});

describe('a fight on the Duskhound', () => {
  const HOUND = fileOf('mob-duskhound');
  const along = (inst, name) => {
    inst.root.updateMatrixWorld(true);
    return bone(inst, name).localToWorld(new THREE.Vector3(0, 0.5, 0));
  };

  it('crouches with its hind legs gathered as the windup runs, springs with its forelegs out, and falls as it dies', async () => {
    const inst = makeCharacterInstance(await parse(HOUND));
    for (let i = 0; i < 10; i++) stepCharacter(inst, 1 / 30, 0);
    const hips = () => (inst.root.updateMatrixWorld(true), bone(inst, 'hips').getWorldPosition(new THREE.Vector3()).y);
    const rest = { hips: hips(), fore: along(inst, 'arm_L').z, hind: along(inst, 'leg_L').z };
    // The crouch: the haunch sinks and the hind feet come forward under the body (its front is +Z).
    stepCharacter(inst, 1 / 30, 0, { clip: 'windup', t: 1 });
    expect(rest.hips - hips(), 'the haunch sinks').toBeGreaterThan(0.1);
    expect(along(inst, 'leg_L').z - rest.hind, 'the hind legs gather').toBeGreaterThan(0.15);
    // The spring, three frames in: the forelegs reach out in front and the body rises off the crouch.
    stepCharacter(inst, 1 / 30, 0, { clip: 'strike', t: 0.375 });
    expect(along(inst, 'arm_L').z - rest.fore, 'the forelegs reach').toBeGreaterThan(0.2);
    expect(hips()).toBeGreaterThan(rest.hips);
    // The fall: the body goes down to the ground.
    stepCharacter(inst, 1 / 30, 0, { clip: 'death', t: 1 });
    expect(rest.hips - hips(), 'it falls').toBeGreaterThan(0.25);
    stepCharacter(inst, 1 / 30, 0, null);
    expect(Math.abs(hips() - rest.hips)).toBeLessThan(0.05);
  });
});

describe('the Husk shambles', () => {
  it('holds its arms out in front as it stands and as it walks', async () => {
    const inst = makeCharacterInstance(await parse(fileOf('mob-husk')));
    const reach = (name) => {
      inst.root.updateMatrixWorld(true);
      const b = bone(inst, name);
      return b.localToWorld(new THREE.Vector3(0, 0.5, 0)).z - b.getWorldPosition(new THREE.Vector3()).z;
    };
    for (const action of [inst.idle, inst.walk]) {
      for (const a of [inst.idle, inst.walk]) a.setEffectiveWeight(a === action ? 1 : 0);
      for (const t of [0, 0.3, 0.6]) {
        action.time = t * action.getClip().duration;
        inst.mixer.update(0);
        // Half a metre down the arm, the hand is well out in front of the shoulder (its front is +Z).
        expect(reach('arm_L'), `${action.getClip().name} ${t}`).toBeGreaterThan(0.35);
        expect(reach('arm_R'), `${action.getClip().name} ${t}`).toBeGreaterThan(0.35);
      }
    }
  });
});
