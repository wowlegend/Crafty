// armour.ts: the armour a hero wears (scripts/art/sculpt/cast/armour_*.py and hat_*.py, one file a suit). The three heroes stand on the same joints, so a suit
// hangs on the bones of whoever wears it and moves as they do. A part is told by the joint it hangs on, and what lies under it is left out of the
// hero (scripts/art/armour-hides.mjs): nothing pokes through, and a hero in a helm costs less to draw than one with their hair loose.
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { armourLook, SUITS, suitsOf, type ArmourSlot, type SuitLetter } from '../game/armour.ts';
import { STYLES } from '../game/looks.ts';
import { CHILD, HEROES, type HeroId } from '../game/heroes.ts';
import { plainNumbers } from '../utils/plainNumbers.ts';
import { loadCharacterModel } from './characterModels.ts';
import { widenJoints } from './cloneSkinned.ts';
import cinder from './models/armour-cinder.glb?url';
import crown from './models/armour-crown.glb?url';
import crystal from './models/armour-crystal.glb?url';
import dragonCrown from './models/armour-dragon-crown.glb?url';
import dusk from './models/armour-dusk.glb?url';
import iron from './models/armour-iron.glb?url';
import leather from './models/armour-leather.glb?url';
import pale from './models/armour-pale.glb?url';
import antlers from './models/hat-antlers.glb?url';
import captain from './models/hat-captain.glb?url';
import frog from './models/hat-frog.glb?url';
import star from './models/hat-star.glb?url';
import straw from './models/hat-straw.glb?url';
import wreath from './models/hat-wreath.glb?url';

const MODELS: Readonly<Record<(typeof SUITS)[SuitLetter], string>> = { leather, iron, crystal, crown, 'dragon-crown': dragonCrown, cinder, dusk, pale, antlers, captain, frog, star, straw, wreath };
/** The hair of each style on each hero's head, by "long-warden". */
const HAIR = Object.fromEntries(Object.entries(import.meta.glob<string>('./models/style-*.glb', { query: '?url', import: 'default', eager: true })).map(([file, url]) => [file.slice('./models/style-'.length, -'.glb'.length), url]));
type Ranges = Record<'near' | 'far', [start: number, count: number]>;
type Hides = Partial<Record<HeroId, Partial<Record<ArmourSlot, number[]>>>>;

/** Which place a joint's plates are worn at. */
export const partOf = (joint: string): ArmourSlot => (joint === 'head' ? 'head' : /^(shin|foot|toe)/.test(joint) ? 'boots' : joint === 'shield' ? 'offhand' : 'chest');

/** `of` with only the triangles that `keeps` lets through, by their number; on the same corners. */
function some(of: THREE.BufferGeometry, keeps: (t: number, index: ArrayLike<number>) => boolean): THREE.BufferGeometry {
  const { near, far } = of.userData.ranges as Ranges, index = of.index!.array, kept: number[] = [], ranges: Ranges = { near: [0, 0], far: [0, 0] };
  for (const [name, [from, count]] of [['near', near], ['far', far]] as const) {
    const start = kept.length;
    for (let i = from; i < from + count; i += 3) if (keeps(i / 3, index)) kept.push(index[i], index[i + 1], index[i + 2]);
    ranges[name] = [start, kept.length - start];
  }
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(of.attributes)) g.setAttribute(name, a);
  g.setIndex(kept);
  g.boundingSphere = of.boundingSphere;
  g.userData.ranges = ranges;
  g.setDrawRange(...ranges.near);
  return g;
}

/** `of` was cut with `some` and is drawn no more. Its corners are the whole body's, which others draw: only its own list goes. */
function drop(of: THREE.BufferGeometry) {
  for (const name of Object.keys(of.attributes)) of.deleteAttribute(name);
  of.dispose();
}

/** Its glow map is even; this is what it is worth. */
const glowOf = (gltf: GLTF) => 0.8 / Math.max(0.05, Number(gltf.scene.userData.glow) || 1);
const skinOf = (gltf: GLTF) => { let s: THREE.SkinnedMesh | null = null; gltf.scene.traverse((o) => { if (!s && (o as THREE.SkinnedMesh).isSkinnedMesh) s = o as THREE.SkinnedMesh; }); return s! as THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; };

/** Those plates of a suit that are worn at `slots`. */
function plates(skin: THREE.SkinnedMesh<THREE.BufferGeometry>, slots: readonly ArmourSlot[]): THREE.BufferGeometry {
  widenJoints(skin.geometry);
  const parts = skin.skeleton.bones.map((b) => slots.includes(partOf(b.name))), { numbers, from, step } = plainNumbers(skin.geometry.getAttribute('skinIndex'));
  return some(skin.geometry, (t, index) => parts[numbers[from + index[t * 3] * step]]);
}

const _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();
/** The way a forearm's outer side faces as the hero is made, and how far off the bone the shield is strapped, m; and where on the back it hangs, over a cloak. */
const OUTER = new THREE.Vector3(0.92, 0.262, -0.292).normalize(), OFF_M = 0.075, BACK = new THREE.Vector3(0, -0.06, -0.235), SWAP_S = 0.22, RAISE_S = 0.1;

/** The shield, on the left forearm where that hand is free and else on the back. */
class Shield {
  readonly bone = new THREE.Bone();
  private readonly fore: THREE.Object3D;
  private readonly hand: THREE.Object3D;
  private readonly chest: THREE.Object3D;
  private back = 0;
  private up = 0;

  constructor(root: THREE.Object3D) {
    this.bone.name = 'shield';
    this.fore = root.getObjectByName('fore_L')!; this.hand = root.getObjectByName('hand_L')!; this.chest = root.getObjectByName('chest')!;
    this.fore.add(this.bone);
  }

  /** After the body is posed and its matrices are up to date. `guards`: it is held up before them. */
  step(dt: number, back: boolean, guards = false) {
    const { fore, chest, bone } = this;
    this.back = Math.max(0, Math.min(1, this.back + (back ? dt : -dt) / SWAP_S));
    const k = this.back * this.back * (3 - 2 * this.back), size = fore.matrixWorld.getMaxScaleOnAxis(); // a giant's is a giant's
    // It keeps its head up as the arm swings, as a hand on its strap would have it, but goes some of the way with the arm.
    fore.getWorldQuaternion(_q); fore.getWorldPosition(_a); this.hand.getWorldPosition(_b);
    _x.copy(OUTER).applyQuaternion(_q);
    this.up = Math.max(0, Math.min(1, this.up + (guards && !back ? dt : -dt) / RAISE_S));
    if (this.up > 0) { chest.getWorldQuaternion(_p); _z.set(0, 0, 1).applyQuaternion(_p); _z.y = 0; _x.lerp(_z.normalize(), this.up * 0.85).normalize(); }
    _c.copy(_b).sub(_a).normalize().cross(_x);
    const upright = Math.sqrt(Math.max(0, 1 - _x.y * _x.y));
    _y.set(-_x.y * _x.x, 1 - _x.y * _x.y, -_x.y * _x.z).multiplyScalar(2.2 * upright).add(_c).normalize();
    _z.crossVectors(_x, _y).normalize(); _y.crossVectors(_z, _x);
    _p.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    _a.lerp(_b, 0.52).addScaledVector(_x, (OFF_M + this.up * 0.05) * size);
    if (k > 0) {
      chest.getWorldQuaternion(_q); chest.getWorldPosition(_b);
      _b.add(_c.copy(BACK).multiplyScalar(size).applyQuaternion(_q));
      _z.set(1, 0, 0).applyQuaternion(_q); _x.set(0, 0, -1).applyQuaternion(_q); _y.crossVectors(_z, _x);
      _q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
      _a.lerp(_b, k); _p.slerp(_q, k);
    }
    fore.getWorldQuaternion(_q).invert();
    bone.quaternion.copy(_q).multiply(_p);
    fore.worldToLocal(bone.position.copy(_a));
    bone.updateMatrixWorld(true);
  }
}

export interface Dressed {
  look: string;
  /** The hero without what the armour covers. */
  geometry: THREE.BufferGeometry;
  plates: { geometry: THREE.BufferGeometry; skeleton: THREE.Skeleton; like: THREE.MeshStandardMaterial; /** How bright what glows on it is (its glow map is even). */ glow: number; /** It takes the colour of the hero's hair. */ hair?: boolean; /** Whose pictures these are (nearPictures.ts). */ of: GLTF; /** It is the shield, which one's own eyes see as well. */ held: boolean }[];
  shield: Shield | null;
  /** The plates are in the picture, so what they cover may go. */
  covers?: () => void;
  dispose(): void;
}

/** What of a hero (heroBody.tsx) the armour asks and sets. */
export interface Wearer { id: HeroId; root: THREE.Object3D; geometry: THREE.BufferGeometry; far: boolean; flash: number; light: number; /** What their hair's colour is over what it was painted. */ hair: THREE.Color; worn: Dressed | null }

/** `hero` in what `look` says (game/armour.ts), once its suits are here. One that would not come is left off. `own`: the player's, whose shield is drawn by itself. */
export async function dress(hero: Pick<Wearer, 'root' | 'geometry' | 'id'>, look: string, own = false): Promise<Dressed> {
  const child = HEROES.some((h) => h.id === hero.id && h.child);
  const suits = await Promise.all([...suitsOf(child ? `${look[0]}--${look[3]}` : look)].map(async ([letter, slots]) => ({ slots, model: await loadCharacterModel(MODELS[SUITS[letter]]) })));
  const style = STYLES[Number(look[4]) - 1], hair = style && await loadCharacterModel(HAIR[`${style}-${hero.id}`]!);
  const out: Dressed['plates'] = [], covered: number[][] = [];
  let shield: Shield | null = null;
  for (const { slots, model } of suits) {
    if (!model) continue;
    const skin = skinOf(model.gltf), hides = (model.gltf.scene.userData.hides as Hides | undefined)?.[hero.id];
    if (slots.includes('offhand')) shield = new Shield(hero.root);
    const bones = skin.skeleton.bones.map((b) => (b.name === 'shield' ? shield?.bone : hero.root.getObjectByName(b.name)) as THREE.Bone ?? hero.root as THREE.Bone);
    const rest = child ? skin.skeleton.boneInverses.map((m, i) => (skin.skeleton.bones[i].name === 'head' ? m.clone().premultiply(_m.makeScale(CHILD.head, CHILD.head, CHILD.head)) : m)) : skin.skeleton.boneInverses;
    const parts: readonly (readonly ArmourSlot[])[] = own ? [slots.filter((s) => s !== 'offhand'), slots.filter((s) => s === 'offhand')].filter((p) => p.length) : [slots];
    for (const part of parts) out.push({ geometry: plates(skin, part), skeleton: new THREE.Skeleton(bones, rest), like: skin.material, glow: glowOf(model.gltf), of: model.gltf, held: own && part[0] === 'offhand' });
    for (const s of slots) if (hides?.[s]) covered.push(hides[s]);
  }
  if (hair) {
    const skin = skinOf(hair.gltf), goes = (hair.gltf.scene.userData.hides as Hides | undefined)?.[hero.id]?.head;
    widenJoints(skin.geometry);
    out.push({ geometry: some(skin.geometry, () => true), skeleton: new THREE.Skeleton(skin.skeleton.bones.map((b) => (hero.root.getObjectByName(b.name) ?? hero.root) as THREE.Bone), skin.skeleton.boneInverses), like: skin.material, glow: 0, hair: true, of: hair.gltf, held: false });
    if (goes) covered.push(goes);
  }
  const all = hero.geometry.index!.count / 3, hid = new Uint8Array(all), sure = covered.filter((runs) => runs.reduce((a, n) => a + n, 0) === all);
  for (const runs of sure) { let at = 0; runs.forEach((n, i) => { if (i % 2) hid.fill(1, at, at + n); at += n; }); }
  const geometry = sure.length ? some(hero.geometry, (t) => !hid[t]) : hero.geometry;
  return { look, geometry, plates: out, shield, dispose() { for (const p of out) { p.skeleton.dispose(); drop(p.geometry); } if (geometry !== hero.geometry) drop(geometry); shield?.bone.removeFromParent(); } };
}

/** One piece with nobody in it, as it lies on the ground: at rest, about its own middle, in the far copy's few triangles. Null where it would not come. */
export async function pieceAlone(item: string, slot: ArmourSlot): Promise<{ geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial; glow: number } | null> {
  const [letter] = suitsOf(armourLook({ [slot]: item })).keys(), model = letter && await loadCharacterModel(MODELS[SUITS[letter]]);
  if (!model) return null;
  const skin = skinOf(model.gltf), of = plates(skin, [slot]), index = of.index!.array, [from, count] = (of.userData.ranges as Ranges).far, at = new Map<number, number>(), list: number[] = [], v = new THREE.Vector3();
  model.gltf.scene.updateMatrixWorld(true);
  for (let i = from; i < from + count; i++) { const n = index[i]; if (!at.has(n)) at.set(n, at.size); list.push(at.get(n)!); }
  const p = new Float32Array(at.size * 3), n = new Float32Array(at.size * 3), uv = new Float32Array(at.size * 2), N = of.getAttribute('normal'), U = of.getAttribute('uv'), C = of.getAttribute('color') as THREE.BufferAttribute | undefined, c = C && new Float32Array(at.size * 3);
  for (const [was, now] of at) {
    skin.getVertexPosition(was, v).toArray(p, now * 3);
    for (let k = 0; k < 3; k++) n[now * 3 + k] = N.getComponent(was, k);
    uv[now * 2] = U.getX(was); uv[now * 2 + 1] = U.getY(was);
    if (c && C) for (let k = 0; k < 3; k++) c[now * 3 + k] = C.getComponent(was, k);
  }
  drop(of);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(p, 3)); geometry.setAttribute('normal', new THREE.BufferAttribute(n, 3)); geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (c) geometry.setAttribute('color', new THREE.BufferAttribute(c, 3));
  geometry.setIndex(list);
  geometry.center();
  return { geometry, material: skin.material, glow: glowOf(model.gltf) };
}
