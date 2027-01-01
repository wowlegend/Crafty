// burnAway.ts: how a body leaves the world once it lies there: it burns away by a grain (render/mobNodeMaterials.ts) and goes up in embers, in the colour of
// what killed it. Every monster's, whoever felled it; the Shadow Dragon has a fall of its own (dragon/fall.ts).
import * as THREE from 'three';
import { fightLine } from '../audio/fightLine.ts';
import type { DamageKind } from '../GameMethods.ts';
import type { Triple } from '../types/place.ts';
import { flatBonesOf } from './flatBones.ts';
import { makeFire } from './puffFire.tsx';

/** The embers of every body that burns, drawn in one (systems/SimplifiedNPCSystem.tsx). */
export const embers = makeFire(360);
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

/** One frame of it: `k` of the way gone, `dt` in the seconds of the world. */
export function burnAway(body: THREE.Object3D, k: number, kind: keyof typeof COLOURS, dt: number) {
  if (!(k > 0)) return;
  const ash = ASH[kind], ember = COLOURS[kind][1];
  if (!body.userData.burns) { body.userData.burns = true; fightLine.hear?.ash([body.position.x, body.position.y, body.position.z]); }
  let skin: THREE.Mesh | null = null;
  body.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    Object.assign(o.userData, { burnt: k, ash });
    // The ground shows no whole shadow of what is mostly holes.
    if (k > 0.5) o.castShadow = false;
    if (o instanceof THREE.SkinnedMesh && !skin) skin = o;
  });
  const from = skin as THREE.SkinnedMesh | null;
  if (!from || !(dt > 0) || k > 0.94) return;
  const want = RATE * dt * (0.5 + k), n = Math.min(MOST, Math.floor(want) + (Math.random() < want % 1 ? 1 : 0));
  for (let i = 0; i < n; i++) {
    somewhereOn(from, _at);
    const side = () => (Math.random() - 0.5) * 0.9;
    embers.spark(_at.x, _at.y, _at.z, side(), 0.5 + Math.random() * 1.3, side(), 0.05 + Math.random() * 0.07, 0.7 + Math.random() * 0.9, 'ember', 0.7, ember);
    if (Math.random() > 0.34) continue;
    const size = 0.22 + Math.random() * 0.3;
    embers.spark(_at.x, _at.y + size * 0.42, _at.z, side() * 0.3, 0.9 + Math.random() * 0.5, side() * 0.3, size, 0.34 + Math.random() * 0.2, 'flame', 1.5, kind === 'physical' || kind === 'fireball' ? [1, 0, 0] : ember);
  }
}
