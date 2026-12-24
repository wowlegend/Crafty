// The cast's model files (scripts/art/sculpt) and how a body plays them (render/characterInstance.js): each file is parsed
// by three's own GLTFLoader, as the game parses it, and its instance is stepped as render/CharacterBody.jsx steps it.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {
  HUB_NPC_MODEL_URLS, MOB_MODEL_URLS, SETTLER_MODEL_URLS, characterModelUrl, characterModel, loadCharacterModel, _resetCharacterModels,
} from '../../src/render/characterModels.js';
import { withoutPictures } from './_modelsFromDisk.js';
import { combatPose, drawAs, foldFar, lookAt, makeCharacterInstance, stepCharacter } from '../../src/render/characterInstance.js';
import { WINDUP_MS } from '../../src/game/attackTelegraph.js';
import { DEATH_DISSOLVE_MS, DEATH_FALL_MS } from '../../src/game/deathFx.js';
import { HUB_NPCS, makeNpcEntity } from '../../src/world/npcSpawn.js';
import { HYBRIDS, hybridAlly } from '../../src/game/hybrids.js';
import { MOVES_AS } from '../../src/motion/recordings.ts';
import { movesOf } from './_bodies.js';
import { mobEntity } from '../../src/game/mobTypes.js';

const FIGHT = ['windup', 'strike', 'hit', 'death'];
const HOUND = ['idle', 'walk', 'run', ...FIGHT, 'joy', 'howl'];
// Each sculpted monster and animal (folk.test.js has the people): where its kind stands (0.6 under its middle), how tall it is and what it does.
const CAST = [
  { name: 'mob-husk', foot: -0.6, tall: [1.9, 2.4], clips: ['idle', 'walk', ...FIGHT], glow: true },
  { name: 'mob-siltwarden', foot: -0.6, tall: [3.2, 4.2], clips: ['idle', 'walk', ...FIGHT, 'stampup', 'stamp', 'stagger'], glow: true, guardian: true },
  { name: 'mob-mossbrute', foot: -0.6, tall: [3.05, 3.8], clips: ['idle', 'walk', ...FIGHT], glow: true },
  { name: 'mob-duskhound', foot: -0.6, tall: [1.5, 2.1], clips: ['idle', 'walk', 'run', ...FIGHT], glow: true },
  { name: 'mob-ox', foot: -0.6, tall: [1.6, 2.6], clips: ['idle', 'walk', 'run', ...FIGHT, 'joy'] },
  { name: 'mob-boar', foot: -0.6, tall: [1.0, 1.6], clips: ['idle', 'walk', 'run', ...FIGHT, 'joy'] },
  { name: 'mob-spider', foot: -0.6, tall: [1.2, 2.4], clips: ['idle', 'walk', 'run', ...FIGHT], glow: true, legs: 8 },
  { name: 'mob-dreadweaver', foot: -0.6, tall: [1.2, 2.4], clips: ['idle', 'walk', 'run', ...FIGHT], glow: true, legs: 8 },
  { name: 'mob-marrowspinner', foot: -0.6, tall: [1.2, 2.4], clips: ['idle', 'walk', 'run', ...FIGHT], glow: true, legs: 8 },
  { name: 'mob-grimhound', foot: -0.6, tall: [1.4, 2.2], clips: ['idle', 'walk', 'run', ...FIGHT], glow: true, coat: true },
  { name: 'mob-bonehide', foot: -0.6, tall: [1.6, 2.6], clips: ['idle', 'walk', 'run', ...FIGHT, 'joy'], glow: true, coat: true },
  { name: 'mob-skitterling', foot: -0.6, tall: [0.6, 1.2], clips: ['idle', 'walk', 'run', ...FIGHT], glow: true, legs: 8 },
  { name: 'boss-gloam', foot: -0.6, tall: [2.2, 3.2], clips: ['idle', 'walk', 'run', ...FIGHT, 'stagger'], glow: true, guardian: true, coat: true },
  { name: 'pet-storm-pup', foot: 0, tall: [0.75, 1.15], clips: HOUND, glow: true, coat: true },
  { name: 'pet-storm-youth', foot: 0, tall: [1.4, 2.0], clips: HOUND, glow: true, coat: true },
  { name: 'pet-storm-grown', foot: 0, tall: [2.5, 3.4], clips: HOUND, glow: true, coat: true },
  { name: 'pet-storm-mother', foot: 0, tall: [4.0, 5.6], clips: HOUND, glow: true, coat: true },
];

const parsed = new Map();
const files = new Map();
function file(name) {
  if (!files.has(name)) files.set(name, withoutPictures(readFileSync(new URL(`../../src/render/models/${name}.glb`, import.meta.url))));
  return files.get(name);
}
function parse(name) {
  if (!parsed.has(name)) {
    parsed.set(name, new Promise((resolve, reject) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(file(name).ab, '', (g) => resolve(foldFar(g)), reject)));
  }
  return parsed.get(name);
}
const skinned = (root) => { const out = []; root.traverse((o) => { if (o.isSkinnedMesh) out.push(o); }); return out; };
const bone = (inst, name) => inst.root.getObjectByName(name);
const V = new THREE.Vector3();

/** Every skinned vertex's height at the pose the instance holds: the lowest and the highest. */
function heights(meshes, every = 3) {
  const ys = [];
  for (const m of meshes) {
    m.skeleton.update();
    const n = m.geometry.getAttribute('position').count;
    for (let i = 0; i < n; i += every) { m.getVertexPosition(i, V); ys.push(V.y); }
  }
  ys.sort((a, b) => a - b);
  return [ys[0], ys[ys.length - 1], ys[Math.floor(ys.length * 0.95)]];
}
const drawn = (inst) => inst.meshes.map(({ mesh }) => mesh);

describe.each(CAST)('$name', ({ name, foot, tall, clips, glow, guardian, coat, legs }) => {
  it('is one skinned body in baked maps inside its budget, with the clips its kind needs', async () => {
    const at = new URL(`../../src/render/models/${name}.glb`, import.meta.url);
    expect(statSync(at).size).toBeLessThan(guardian ? 3_200_000 : 1_400_000);
    const gltf = await parse(name);
    const meshes = skinned(gltf.scene);
    // One body is one draw: its face, eyes and embers are in the same mesh. A guardian's crust comes off, so it is a second.
    expect(meshes.map((m) => m.name)).toEqual(guardian ? [name, `${name}-crust`] : [name]);
    const [body] = file(name).json.materials;
    expect(body.normalTexture && body.occlusionTexture && body.pbrMetallicRoughness.baseColorTexture).toBeTruthy();
    expect(!!body.emissiveTexture || !glow).toBe(true);
    for (const m of meshes) {
      const { near, far } = m.geometry.userData.ranges;
      expect(near[1] / 3).toBeLessThan(coat ? 32_000 : guardian ? 30_000 : 26_000);
      expect(far[1] / 3, 'what a shadow and a far body cost').toBeLessThan(4500);
      expect(m.geometry.getAttribute('uv')).toBeTruthy();
      drawAs(m.geometry, 'far');
      expect(m.geometry.drawRange).toMatchObject({ start: near[1], count: far[1] });
      drawAs(m.geometry, 'near');
      expect(m.geometry.drawRange).toMatchObject({ start: 0, count: near[1] });
    }
    expect(meshes[0].skeleton.bones.length).toBeLessThan(42);
    const joints = meshes[0].skeleton.bones.map((b) => b.name);
    expect(joints).toContain('root');
    expect(joints).toContain('head');
    expect(gltf.animations.map((a) => a.name).sort()).toEqual([...clips].sort());
    expect(gltf.scene.userData.walkMps).toBeGreaterThan(0.3);
    if (clips.includes('run')) expect(gltf.scene.userData.runMps).toBeGreaterThan(gltf.scene.userData.walkMps * 1.5);
    for (const [spring] of gltf.scene.userData.springs || []) expect(joints).toContain(spring);
  });

  it('stands on the ground at its kind\'s height', async () => {
    const inst = makeCharacterInstance(await parse(name));
    if (inst.idle) inst.idle.time = 0; // each begins elsewhere in its breath, and is measured where that begins
    stepCharacter(inst, 1 / 30, 0);
    inst.root.updateWorldMatrix(true, true);
    const [lo, hi] = heights(drawn(inst), 1);
    expect(lo).toBeGreaterThan(foot - 0.06);
    expect(lo).toBeLessThan(foot + 0.05);
    expect(hi - lo).toBeGreaterThan(tall[0]);
    expect(hi - lo).toBeLessThan(tall[1]);
  });

  it.skipIf(legs)('keeps out of the ground in every clip, and lies on it when it dies', async () => {
    const inst = makeCharacterInstance(await parse(name));
    for (const clip of clips.filter((c) => c !== 'death' && c !== 'joy')) {
      const a = inst.combat[clip] || inst.folk[clip] || inst[clip];
      for (const o of [inst.idle, inst.walk, inst.run]) o?.setEffectiveWeight(0);
      a.setEffectiveWeight(1);
      for (const t of [0, 0.25, 0.5, 0.75]) {
        a.time = t * a.getClip().duration;
        inst.mixer.update(0);
        inst.root.updateWorldMatrix(true, true);
        expect(heights(drawn(inst))[0], `${clip} at ${t}`).toBeGreaterThan(foot - 0.14);
      }
      a.setEffectiveWeight(0);
    }
    if (!clips.includes('death')) return;
    for (let i = 0; i < 20; i++) stepCharacter(inst, 1 / 30, 0, { clip: 'death', t: 1 });
    inst.root.updateWorldMatrix(true, true);
    const [lo, , flank] = heights(drawn(inst)); // an ox on its side holds one horn up
    expect(flank - lo, 'the body still stands').toBeLessThan(tall[0] * 0.66);
  });

  it.skipIf(legs)('plants its feet: a foot on the ground holds its place at the speed the clip is keyed for', async () => {
    const gltf = await parse(name);
    const inst = makeCharacterInstance(gltf);
    for (const [clip, mps] of [['walk', inst.walkMps], ['run', inst.runMps]]) {
      const a = inst[clip];
      if (!a) continue;
      for (const o of [inst.idle, inst.walk, inst.run]) o?.setEffectiveWeight(o === a ? 1 : 0);
      const d = a.getClip().duration;
      const n = 48;
      const path = [];
      for (let i = 0; i <= n; i++) {
        a.time = (i / n) * d * 0.999;
        inst.mixer.update(0);
        inst.root.updateWorldMatrix(true, true);
        path.push(['foot_L', 'foot_R'].map((b) => bone(inst, b).getWorldPosition(new THREE.Vector3())));
      }
      for (const side of [0, 1]) {
        const low = Math.min(...path.map((p) => p[side].y));
        let slip = 0, held = 0;
        for (let i = 1; i <= n; i++) {
          const p = path[i][side], q = path[i - 1][side];
          if (p.y > low + 0.035 || q.y > low + 0.035) continue;
          slip += Math.abs((p.z - q.z) / (d / n) + mps);
          held += 1;
        }
        expect(held, `${clip}: the foot never stands`).toBeGreaterThan(3);
        expect(slip / held, `${clip}: a standing foot slides`).toBeLessThan(mps * 0.4 + 0.15);
      }
    }
  });

  it('loops without a seam', async () => {
    const gltf = await parse(name);
    for (const clip of gltf.animations.filter((a) => ['idle', 'walk', 'run'].includes(a.name))) {
      for (const track of clip.tracks) {
        const size = track.getValueSize();
        const v = track.values;
        const last = v.length - size;
        if (size === 4) {
          const dot = Math.abs(v[0] * v[last] + v[1] * v[last + 1] + v[2] * v[last + 2] + v[3] * v[last + 3]);
          expect(dot, `${clip.name} ${track.name}`).toBeGreaterThan(1 - 1e-4);
        } else {
          for (let k = 0; k < size; k++) expect(Math.abs(v[k] - v[last + k]), `${clip.name} ${track.name}`).toBeLessThan(4e-3);
        }
      }
    }
  });
});

describe('which characters draw a model', () => {
  it('every hub neighbour does, each their own; a role with no model keeps the box', () => {
    const at = (npc) => makeNpcEntity(npc, 1, 0);
    const urls = HUB_NPCS.map((n) => characterModelUrl(at(n)));
    for (const url of urls) expect(url).toBeTruthy();
    expect(new Set(urls).size).toBe(Object.keys(HUB_NPC_MODEL_URLS).length);
    expect(characterModelUrl(at({ role: 'bard', name: 'Nobody', color: '#888888', glyph: '?' }))).toBeNull();
    expect(characterModelUrl(null)).toBeNull();
  });

  it('a wild mob draws its type\'s, and still does once it is bound; a settler is one of two for life; two braided are what they became', () => {
    const at = (type, extra = {}) => ({ ...mobEntity(type, 1, new THREE.Vector3()), ...extra });
    for (const [type, url] of Object.entries(MOB_MODEL_URLS)) {
      expect(characterModelUrl(at(type))).toBe(url);
      expect(characterModelUrl(at(type, { isAlly: true }))).toBe(url);
      expect(characterModelUrl(at(type, { bodySize: [1, 1, 1] }))).toBeNull();
    }
    const braids = Object.values(HYBRIDS).map((def) => characterModelUrl(hybridAlly(def, 1, new THREE.Vector3())));
    expect(braids.every(Boolean)).toBe(true);
    expect(new Set(braids).size).toBe(4);
    expect(new Set([6, 7].map((id) => characterModelUrl({ ...at('villager'), id })))).toEqual(new Set(SETTLER_MODEL_URLS));
    expect(characterModelUrl({ ...at('villager'), id: 6 })).toBe(characterModelUrl({ ...at('villager'), id: 6 }));
  });
});

it.each(Object.entries(MOVES_AS))('%s stands on the bones of the %s whose moves it borrows', async (name, as) => {
  const rest = async (n) => { const at = new Map(); (await parse(n)).scene.traverse((o) => { if (o.isBone) at.set(o.name, o.position); }); return at; };
  const mine = await rest(name);
  for (const [bone, at] of await rest(as)) expect(mine.get(bone)?.distanceTo(at), bone).toBeLessThan(0.002);
});

describe('loading', () => {
  beforeEach(() => _resetCharacterModels());

  it('loads a model once for every body that draws it', async () => {
    const load = vi.fn(async () => ({ scene: new THREE.Group(), animations: [] }));
    const [a, b] = await Promise.all([loadCharacterModel('m.glb', load), loadCharacterModel('m.glb', load)]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(characterModel('m.glb')).toBe(a);
  });

  it('a failed load is told as null to everyone who waits for it, and the next body asks anew', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const load = vi.fn(async () => { throw new Error('404'); });
    expect(await Promise.all([loadCharacterModel('gone.glb', load), loadCharacterModel('gone.glb', load)])).toEqual([null, null]);
    expect(load).toHaveBeenCalledTimes(1);
    const model = { gltf: {} };
    expect(await loadCharacterModel('gone.glb', async () => model)).toBe(model);
    warn.mockRestore();
  });
});

describe('a body', () => {
  it('owns its bones: posing one leaves another alone', async () => {
    const gltf = await parse('mob-duskhound');
    const a = makeCharacterInstance(gltf);
    const b = makeCharacterInstance(gltf);
    stepCharacter(b, 0, 0);
    const before = bone(b, 'chest').quaternion.clone();
    stepCharacter(a, 1.2, 0);
    expect(bone(b, 'chest').quaternion.equals(before)).toBe(true);
    expect(bone(a, 'chest').quaternion.angleTo(before)).toBeGreaterThan(0.001);
  });

  it('stands, walks and runs by its ground speed, on weights that always make one whole pose', async () => {
    const inst = makeCharacterInstance(await parse('mob-duskhound'));
    const go = (mps, s = 1.5) => { for (let i = 0; i < s * 60; i++) stepCharacter(inst, 1 / 60, mps); };
    const weights = () => [inst.idle, inst.walk, inst.run].map((a) => a.getEffectiveWeight());
    const whole = () => expect(weights().reduce((x, y) => x + y, 0)).toBeCloseTo(1, 5);
    go(0); expect(weights()).toEqual([1, 0, 0]);
    go(inst.walkMps); whole(); expect(weights()[1]).toBeGreaterThan(0.95);
    go(inst.runMps); whole(); expect(weights()[2]).toBeGreaterThan(0.95);
    go(0, 0.1); whole();
    go(0); expect(weights()).toEqual([1, 0, 0]);
  });

  it('is made without its own clips where it never plays them: it goes by recorded moves, or on its own eight legs', async () => {
    const made = async (name, motion) => makeCharacterInstance(await parse(name), motion).mixer.stats.actions.total;
    expect(await made('mob-husk', null), 'one whose moves did not come').toBeGreaterThan(3);
    expect(await made('mob-husk', movesOf('mob-husk'))).toBe(0);
    expect(await made('mob-spider', null)).toBe(0);
  });

  it('a frozen world holds the pose', async () => {
    const inst = makeCharacterInstance(await parse('mob-husk'));
    for (let i = 0; i < 40; i++) stepCharacter(inst, 1 / 60, 1);
    const q = bone(inst, 'thigh_L').quaternion.clone();
    for (let i = 0; i < 10; i++) stepCharacter(inst, 0, 1);
    expect(bone(inst, 'thigh_L').quaternion.toArray().every((v, i) => Math.abs(v - q.toArray()[i]) < 1e-5)).toBe(true);
  });

  it('turns its head to what it watches, gives up on what is behind it, and does not wind up over time', async () => {
    const inst = makeCharacterInstance(await parse('mob-duskhound'));
    const facing = () => { inst.root.updateWorldMatrix(true, true); const v = new THREE.Vector3(0, 0, 1).applyQuaternion(bone(inst, 'head').getWorldQuaternion(new THREE.Quaternion())); return Math.atan2(v.x, v.z); };
    const watch = (to, s) => { for (let i = 0; i < s * 60; i++) { stepCharacter(inst, 0, 0); lookAt(inst, 1 / 60, to); } return facing(); };
    const ahead = watch(null, 1);
    const left = watch(new THREE.Vector3(3, 1.4, 3), 2);
    expect(left - ahead).toBeGreaterThan(0.5);
    expect(Math.abs(watch(new THREE.Vector3(3, 1.4, 3), 4) - left)).toBeLessThan(0.02);
    expect(Math.abs(watch(new THREE.Vector3(0.2, 1.4, -4), 3) - ahead)).toBeLessThan(0.05);
  });

  it('loose parts trail a moving body, settle when it stops, and never stretch', async () => {
    const inst = makeCharacterInstance(await parse('mob-duskhound'));
    expect(inst.springs.length).toBeGreaterThan(2);
    const s = inst.springs[0];
    const skeleton = inst.meshes[0].mesh.skeleton, i = skeleton.bones.indexOf(s.bone), still = new THREE.Matrix4(), at = () => inst.flat.worldOf(skeleton, i, still, new THREE.Matrix4());
    const lag = () => s.tip.clone().applyMatrix4(at()).z - inst.root.position.z;
    const go = (v, secs) => { for (let i = 0; i < secs * 60; i++) { inst.root.position.z += v / 60; stepCharacter(inst, 1 / 60, 0); inst.flat.place(still, 1 / 60); } };
    go(0, 2);
    const rest = lag();
    const length = () => new THREE.Vector3().setFromMatrixPosition(at()).distanceTo(s.tip.clone().applyMatrix4(at()));
    const long = length();
    go(4, 0.6);
    expect(lag(), 'it does not trail').toBeLessThan(rest - 0.02);
    expect(length()).toBeCloseTo(long, 4);
    go(0, 3);
    expect(Math.abs(lag() - rest)).toBeLessThan(0.04); // the idle breathes under it
  });
});

describe('a fight', () => {
  const out = { clip: '', t: 0 };
  const pose = (e, now = 10_000, wnow = 50_000, strikeMs = 550, hitMs = 420) => {
    const p = combatPose(e, now, wnow, strikeMs, out, hitMs);
    return p && { clip: p.clip, t: +p.t.toFixed(3) };
  };

  it('takes its clip from the stamps the mob render reads: death, then a hit, then the windup, then the strike', () => {
    expect(pose(null)).toBe(null);
    expect(pose({})).toBe(null);
    expect(pose({ windupUntil: 50_000 + WINDUP_MS / 2 })).toEqual({ clip: 'windup', t: 0.5 });
    expect(pose({ lastAttackTime: 50_000 - 110 })).toEqual({ clip: 'strike', t: 0.2 });
    expect(pose({ lastAttackTime: 50_000 - 600 })).toBe(null);
    expect(pose({ lastAttackTime: 50_000 - 110 }, 10_000, 50_000, 0), 'a model with no strike').toBe(null);
    expect(pose({ lastHit: 10_000 - 105, windupUntil: 50_100 })).toEqual({ clip: 'hit', t: 0.25 });
    expect(pose({ lastHit: 10_000 - 420, windupUntil: 50_100 }).clip).toBe('windup');
    // The fall runs its own length from the killing blow, then holds, whatever is left of the corpse's time.
    const died = (ms) => ({ dyingUntil: 10_000 + DEATH_DISSOLVE_MS - ms, lastHit: 9_990 });
    expect(pose(died(0))).toEqual({ clip: 'death', t: 0 });
    expect(pose(died(DEATH_FALL_MS / 2))).toEqual({ clip: 'death', t: 0.5 });
    expect(pose(died(DEATH_FALL_MS + 200))).toEqual({ clip: 'death', t: 1 });
  });

  it('the Silt Warden warns of its stamp, stamps, and reels when its crust comes off', async () => {
    const { combat } = makeCharacterInstance(await parse('mob-siltwarden'));
    const at = (e) => { const p = combatPose(e, 10_000, 50_000, 600, out, 400, combat); return p && [p.clip, +p.t.toFixed(2)]; };
    expect(at({ warnAt: 50_000 - 550 })).toEqual(['stampup', 0.5]);
    expect(at({ waveAt: 50_000 - 300 })).toEqual(['stamp', 0.5]);
    expect(at({ waveAt: 50_000 - 900 })).toBe(null);
    expect(at({ crackedAt: 50_000 - 600, warnAt: 0, windupUntil: 50_100 })).toEqual(['stagger', 0.5]);
  });

  it('a windup gives way to its strike with no dip back to standing', async () => {
    const inst = makeCharacterInstance(await parse('mob-husk'));
    for (let i = 0; i < 20; i++) stepCharacter(inst, 1 / 60, 0, { clip: 'windup', t: i / 19 });
    stepCharacter(inst, 1 / 60, 0, { clip: 'strike', t: 0 });
    expect(inst.combat.strike.getEffectiveWeight()).toBeGreaterThan(0.98);
    expect(inst.idle.getEffectiveWeight()).toBeLessThan(0.02);
  });
});
