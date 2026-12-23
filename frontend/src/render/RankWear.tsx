// RankWear.tsx: what a mob's rank puts on an authored body (night/eliteLook.js: a crest, a captain's banner, a blood lord's
// crown and shoulders). The pieces are laid out on the model's own measured head and chest and hang from that bone, so a
// crown sits on the skull it belongs to and turns with it. All of one stuff on one bone are one mesh, made once a model.
import { createPortal } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { featureColor } from '../game/mobFeatures.js';
import { crestGlow, rankFeatures } from '../night/eliteLook.js';
import type { Feature } from './MobFeature.tsx';

type Skinned = THREE.SkinnedMesh<THREE.BufferGeometry>;

const HEAD = new Set(['head', 'hood']);
const CHEST = ['chest', 'body']; // the first of these a rig has
const SKULL = 0.85; // this share of a head's vertices stand under its skull's top; the rest are spikes, which a crown sits among
const _v = new THREE.Vector3();

/** An authored body's head and chest in the dims night/eliteLook.js lays a rank out by, in the body's rest frame, or null
 *  for a rig without them. */
export interface WearDims {
  chestBone: string;
  bodyW: number; bodyH: number; bodyD: number;
  headW: number; headH: number; headD: number;
  chestTop: number; chestW: number; chestBack: number;
}

function measure(mesh: Skinned): WearDims | null {
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
  const names = mesh.skeleton.bones.map((b) => b.name);
  const chestBone = CHEST.find((n) => names.includes(n));
  if (!chestBone) return null;
  const head = new THREE.Box3(), chest = new THREE.Box3(), ys: number[] = [];
  for (let i = 0; i < position.count; i++) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, best)) best = k;
    const bone = names[skinIndex.getComponent(i, best)];
    const on = HEAD.has(bone) ? head : bone === chestBone ? chest : null;
    if (!on) continue;
    on.expandByPoint(_v.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix));
    if (on === head) ys.push(_v.y);
  }
  if (head.isEmpty() || chest.isEmpty()) return null;
  const skullTop = ys.sort((a, b) => a - b)[Math.floor(ys.length * SKULL)];
  return {
    chestBone,
    bodyW: chest.max.x - chest.min.x, bodyH: head.min.y, bodyD: 3 * ((head.min.z + head.max.z) / 2),
    headW: head.max.x - head.min.x, headH: skullTop - head.min.y, headD: head.max.z - head.min.z,
    chestTop: chest.max.y, chestW: chest.max.x - chest.min.x, chestBack: chest.min.z,
  };
}

const measured = new WeakMap<THREE.BufferGeometry, WearDims | null>();
/** Measured once a model: every copy of it shares its geometry. */
export function wearDims(mesh: Skinned) {
  let d = measured.get(mesh.geometry);
  if (d === undefined) measured.set(mesh.geometry, (d = measure(mesh)));
  return d;
}

/** Everything of one stuff on one bone, in that bone's own frame. */
interface Worn { bone: string; tone: string; geometry: THREE.BufferGeometry }

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
function shape({ pos, box, rot = [0, 0, 0], shard }: Feature) {
  const g = shard ? new THREE.OctahedronGeometry(0.5, 0) : new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  return g.applyMatrix4(_m.compose(_p.set(...pos), _q.setFromEuler(_e.set(...rot)), _s.set(...box)));
}

const laid = new WeakMap<THREE.BufferGeometry, Map<string, Worn[]>>();
/** What `rank` puts on the body `mesh` draws, made once for each model and rank; empty for a rig with nowhere to wear it. */
export function rankWear(mesh: Skinned, rank: string): Worn[] {
  let byRank = laid.get(mesh.geometry);
  if (!byRank) laid.set(mesh.geometry, (byRank = new Map()));
  let worn = byRank.get(rank);
  if (worn) return worn;
  worn = [];
  const d = wearDims(mesh);
  const pieces: Feature[] = d ? rankFeatures(rank, d) : [];
  for (const [on, bone] of [['head', 'head'], ['chest', d?.chestBone ?? '']]) {
    const rest = mesh.skeleton.boneInverses[mesh.skeleton.bones.findIndex((b) => b.name === bone)];
    const here = rest ? pieces.filter((f) => f.on === on) : [];
    for (const tone of new Set(here.map((f) => f.tone ?? ''))) {
      worn.push({ bone, tone, geometry: mergeGeometries(here.filter((f) => (f.tone ?? '') === tone).map(shape)).applyMatrix4(rest) });
    }
  }
  byRank.set(rank, worn);
  return worn;
}

const stuffs = new Map<string, THREE.MeshStandardMaterial>();
/** Blood crystal is cut and wet, an ember crest is coals; the pole is dark wood. One of each for the session. */
function stuff(tone: string) {
  let m = stuffs.get(tone);
  if (!m) {
    const cut = tone === 'blood';
    stuffs.set(tone, (m = new THREE.MeshStandardMaterial({
      color: featureColor(tone, '#4a3a2c'), emissive: crestGlow(tone), emissiveIntensity: cut ? 0.5 : 0.6, roughness: cut ? 0.22 : 0.8, metalness: 0,
    })));
  }
  return m;
}

/** A rank's pieces on an authored body: `mesh` is its body's skinned mesh, on its own copy of the bones. */
export function RankWear({ mesh, worn }: { mesh: Skinned; worn: Worn[] }) {
  return worn.map(({ bone, tone, geometry }) => {
    const on = mesh.skeleton.bones.find((b) => b.name === bone);
    return on && createPortal(
      <mesh key={bone + tone} name={`rank-${tone}`} geometry={geometry} material={stuff(tone)} receiveShadow dispose={null} />,
      on as unknown as THREE.Scene, undefined,
    );
  });
}
