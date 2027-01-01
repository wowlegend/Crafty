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
/** Embers and small flames off its skin, `rate` a second. */
function sheds(skin: THREE.SkinnedMesh, rate: number, dt: number, ember: Triple, flame: Triple) {
  const want = rate * dt, n = Math.min(MOST, Math.floor(want) + (Math.random() < want % 1 ? 1 : 0)), side = () => (Math.random() - 0.5) * 0.9;
  for (let i = 0; i < n; i++) {
    somewhereOn(skin, _at);
    embers.spark(_at.x, _at.y, _at.z, side(), 0.5 + Math.random() * 1.3, side(), 0.05 + Math.random() * 0.07, 0.7 + Math.random() * 0.9, 'ember', 0.7, ember);
    if (Math.random() > 0.34) continue;
    const size = 0.22 + Math.random() * 0.3;
    embers.spark(_at.x, _at.y + size * 0.42, _at.z, side() * 0.3, 0.9 + Math.random() * 0.5, side() * 0.3, size, 0.34 + Math.random() * 0.2, 'flame', 1.5, flame);
  }
}

const FIRE: Triple = [1, 0, 0];
/** One frame of it: `k` of the way gone, `dt` in the seconds of the world. */
export function burnAway(body: THREE.Object3D, k: number, kind: keyof typeof COLOURS, dt: number) {
  if (!(k > 0)) return;
  const ember = COLOURS[kind][1], skin = burnt(body, k, ASH[kind], true);
  if (!body.userData.burns) { body.userData.burns = true; fightLine.hear?.ash([body.position.x, body.position.y, body.position.z]); }
  if (skin && dt > 0 && k < 0.94) sheds(skin, RATE * (0.5 + k), dt, ember, kind === 'physical' || kind === 'fireball' ? FIRE : ember);
}

/** How long one of the night's takes to be all there, ms of the world. */
export const COMES_MS = 950;
const DARK = new THREE.Color('#5A12FF'), DARK_FIRE: Triple = [0.42, 0.12, 1];
/** The same the other way: what the night sends comes together out of a dark fire where it stands. `left`, how much of it is still to come; `tall`, metres. */
export function comesOut(body: THREE.Object3D, left: number, dt: number, tall: number) {
  const skin = burnt(body, Math.max(0, left), DARK, false), { x, y, z } = body.position;
  if (!(left > 0) || !(dt > 0)) return;
  if (!body.userData.came) {
    body.userData.came = true;
    fightLine.hear?.dark([x, y, z]);
    for (let i = 0; i < 11; i++) {
      const a = (i + Math.random()) / 11 * 6.283, c = Math.cos(a), s = Math.sin(a), big = Math.min(3, Math.max(0.7, tall / 1.9)), size = (0.7 + Math.random() * 0.5) * big;
      embers.spark(x + c * 0.45 * big, y - 0.5 + size * 0.36, z + s * 0.45 * big, c * 0.5, (1.5 + Math.random() * 1.2) * Math.sqrt(big), s * 0.5, size, 0.45 + Math.random() * 0.2, 'flame', 2, DARK_FIRE);
    }
  }
  if (skin) sheds(skin, RATE * left, dt, DARK_FIRE, DARK_FIRE);
}
