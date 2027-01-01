// burnAway.ts: how a body leaves the world once it lies there: it burns away by a grain (render/mobNodeMaterials.ts) and goes up in embers, in the colour of
// what killed it; and how what the night sends comes into it. Every monster's, whoever felled it; the Shadow Dragon has a fall of its own (dragon/fall.ts).
import * as THREE from 'three';
import { fightLine } from '../audio/fightLine.ts';
import type { DamageKind } from '../GameMethods.ts';
import type { Triple } from '../types/place.ts';
import { flatBonesOf } from './flatBones.ts';
import { makeFire } from './puffFire.tsx';

/** The embers of every body that burns, drawn in one (systems/SimplifiedNPCSystem.tsx). */
export const embers = makeFire(600);
/** A second, from a body of a common size. */
const RATE = 75, MOST = 4;

/** What it glows in as it burns, and its embers. What was never of the dark goes up in gold. */
const COLOURS: Readonly<Record<DamageKind | 'beast', readonly [ash: string, ember: Triple]>> = {
  physical: ['#FF3A0A', [1, 0.4, 0.1]], fireball: ['#FF4A08', [1, 0.5, 0.12]], iceball: ['#1E9CFF', [0.3, 0.8, 1.2]], lightning: ['#4A58FF', [0.5, 0.6, 1.4]], arcane: ['#8A1CFF', [0.75, 0.25, 1.3]],
  beast: ['#FF9A2A', [1, 0.75, 0.35]],
};
const ASH = Object.fromEntries(Object.entries(COLOURS).map(([k, [hex]]) => [k, new THREE.Color(hex)])) as Record<keyof typeof COLOURS, THREE.Color>;
const _at = new THREE.Vector3(), _m = new THREE.Matrix4();

/** Somewhere on `skin` as it lies now, in the world. Its bones are not objects that stand anywhere (render/flatBones.ts), so a point goes with the one that holds it most. */
function somewhereOn(skin: THREE.SkinnedMesh, out: THREE.Vector3) {
  const { geometry, skeleton } = skin, place = geometry.getAttribute('position'), i = Math.floor(Math.random() * place.count), flat = flatBonesOf(skeleton);
  if (!flat) return skin.getVertexPosition(i, out).applyMatrix4(skin.matrixWorld);
  const held = geometry.getAttribute('skinWeight'), by = geometry.getAttribute('skinIndex');
  let most = 0;
  for (let c = 1; c < 4; c++) if (held.getComponent(i, c) > held.getComponent(i, most)) most = c;
  const bone = by.getComponent(i, most);
  return out.fromBufferAttribute(place, i).applyMatrix4(skin.bindMatrix).applyMatrix4(skeleton.boneInverses[bone]).applyMatrix4(flat.worldOf(skeleton, bone, skin.matrixWorld, _m));
}

/** Writes on all that is drawn of `body` that `k` of it is gone, and answers with its skin. */
function burnt(body: THREE.Object3D, k: number, ash: THREE.Color, falls: boolean): THREE.SkinnedMesh | null {
  let skin: THREE.SkinnedMesh | null = null;
  body.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    Object.assign(o.userData, { burnt: k, ash });
    // The ground shows no whole shadow of what is mostly holes.
    if (falls && k > 0.5) o.castShadow = false;
    if (o instanceof THREE.SkinnedMesh && !skin) skin = o;
  });
  return skin;
}
/** How many bodies burnt in the last frame and how many have in this: together they give off no more than `WHOLE` of them would, so that a wave that falls at once is no wall of light. */
const WHOLE = 3;
let frame = -1, were = 0, are = 0;
function share() {
  if (frame !== embers.clock) { frame = embers.clock; were = are; are = 0; }
  are += 1;
  return Math.min(1, WHOLE / Math.max(were, are));
}
/** A whole number that is `want` over many frames. */
const several = (want: number) => Math.floor(want) + (Math.random() < want % 1 ? 1 : 0);
/** Embers and small flames off its skin, `rate` a second. */
function sheds(skin: THREE.SkinnedMesh, rate: number, dt: number, ember: Triple, flame: Triple) {
  const n = Math.min(MOST, several(rate * dt)), side = () => (Math.random() - 0.5) * 0.9;
  for (let i = 0; i < n; i++) {
    somewhereOn(skin, _at);
    embers.spark(_at.x, _at.y, _at.z, side(), 0.5 + Math.random() * 1.3, side(), 0.05 + Math.random() * 0.07, 0.7 + Math.random() * 0.9, 'ember', 0.7, ember);
    if (Math.random() > 0.34) continue;
    const size = 0.22 + Math.random() * 0.3;
    embers.spark(_at.x, _at.y + size * 0.42, _at.z, side() * 0.3, 0.9 + Math.random() * 0.5, side() * 0.3, size, 0.34 + Math.random() * 0.2, 'flame', 1.5, flame);
  }
}

/** A blow on one that is broken open throws some of the light out of it: more of it the more it is broken (`hurt`, lightWithin.ts). */
export function spills(body: THREE.Object3D, { hurt, light }: { hurt: number; light: THREE.Color }) {
  let skin: THREE.SkinnedMesh | null = null;
  body.traverseVisible((o) => { if (!skin && o instanceof THREE.SkinnedMesh) skin = o; });
  if (!skin) return;
  const most = Math.max(light.r, light.g, light.b, 1e-3), tint: Triple = [light.r / most, light.g / most, light.b / most], out = () => (Math.random() - 0.5) * 5;
  for (let n = 11 + hurt * 19; n > 0; n--) {
    somewhereOn(skin, _at);
    embers.spark(_at.x, _at.y, _at.z, out(), 0.8 + Math.random() * 3, out(), 0.09 + Math.random() * 0.12, 0.45 + Math.random() * 0.55, 'ember', -7, tint);
  }
}

/** How long the pieces of one that bursts are in the air, ms of the world. */
export const BURSTS_MS = 760;
/** One frame of a body that bursts along its cracks, `t` of the way: in pieces with its light on their edges. */
export function burstsApart(body: THREE.Object3D, t: number, within: { hurt: number; light: THREE.Color }) {
  if (!body.userData.burns) {
    body.userData.burns = true;
    fightLine.hear?.breaks([body.position.x, body.position.y, body.position.z]);
    for (let i = 0; i < 5; i++) spills(body, { hurt: 1, light: within.light });
  }
  const k = Math.min(1.999, 1.0001 + t), most = Math.max(within.light.r, within.light.g, within.light.b, 1e-3);
  within.light.multiplyScalar(1.7 / most);
  body.traverseVisible((o) => { if (o instanceof THREE.Mesh) { o.userData.burnt = k; o.userData.ash = within.light; } });
}

const FIRE: Triple = [1, 0, 0];
/** One frame of it: `k` of the way gone, `dt` in the seconds of the world. */
export function burnAway(body: THREE.Object3D, k: number, kind: keyof typeof COLOURS, dt: number) {
  if (!(k > 0)) return;
  const ember = COLOURS[kind][1], skin = burnt(body, k, ASH[kind], true);
  if (!body.userData.burns) { body.userData.burns = true; fightLine.hear?.ash([body.position.x, body.position.y, body.position.z]); }
  if (skin && dt > 0 && k < 0.94) sheds(skin, RATE * (0.5 + k) * share(), dt, ember, kind === 'physical' || kind === 'fireball' ? FIRE : ember);
}

/** How long one of the night's takes to be all there, ms of the world. */
export const COMES_MS = 950;
const DARK = new THREE.Color('#5A12FF'), DARK_FIRE: Triple = [0.36, 0.07, 1];
/** Flames a second in what it comes out of. */
const WOUND = 130;
/** The same the other way: what the night sends comes together out of a dark fire where it stands. `left`, how much of it is still to come; `tall`, metres. */
export function comesOut(body: THREE.Object3D, left: number, dt: number, tall: number) {
  const skin = burnt(body, Math.max(0, left), DARK, false), { x, y, z } = body.position;
  if (!(left > 0) || !(dt > 0)) return;
  if (!body.userData.came) { body.userData.came = true; fightLine.hear?.dark([x, y, z]); }
  // Two arms of it wind up about where it will stand, from a ring at its feet, and are gone before it is whole.
  const part = share();
  const big = Math.min(3, Math.max(0.7, tall / 1.9)), foot = y - 0.5, up = (1 - left) / 0.8;
  for (let n = up < 1 ? several(WOUND * part * dt) : 0; n > 0; n--) {
    const low = Math.random() < 0.4, k = Math.min(1, up + Math.random() * 0.12), wide = (low ? 0.5 : 0.52 - k * 0.3) * big;
    const a = low ? Math.random() * 6.283 : k * 8 + (n % 2) * 3.14 + Math.random() * 0.3, c = Math.cos(a), s = Math.sin(a), size = (low ? 0.26 : 0.25) * (0.7 + Math.random() * 0.7) * big;
    embers.spark(x + c * wide, foot + size * 0.4 + (low ? 0 : k * tall * 0.82), z + s * wide, -s * 1.1, low ? 0.3 : 0.7, c * 1.1, size, 0.24 + Math.random() * 0.22, 'flame', 1.2, DARK_FIRE);
  }
  if (skin) sheds(skin, RATE * left * part, dt, DARK_FIRE, DARK_FIRE);
}
