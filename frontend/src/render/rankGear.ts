// rankGear.ts: what a monster of the night bears that its own body has not, cut in the forge. RANK (scripts/art/forge/arms/rank_gear.py): a horn of live coal,
// blood turned to crystal, a captain's banner. TRAIT (rank_trait.py): the gate that spells break on, a great pale blade, a quill of a burning mane, a mender's
// seed. Each is one file and one material, asked for when the first who bears it stands.
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { attribute, length, positionLocal, sin, uniform } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { askAgain } from '../utils/askAgain.ts';
import { worldNow } from '../game/worldClock.ts';
import { BodyWearNodeMaterial } from './mobNodeMaterials.ts';
import type { Stuff } from './rankPieces.ts';
import rankUrl from './models/rank-gear.glb?url';
import traitUrl from './models/rank-trait.glb?url';

export interface Gear<Node extends string> { shapes: Readonly<Record<Node, THREE.BufferGeometry>>; material: BodyWearNodeMaterial }
export type RankGear = Gear<Stuff>;
export type TraitThing = 'ward' | 'sword' | 'quill' | 'seed';

/** Plain floats, so that pieces can be turned and joined, each point with which way it swings and how far (`aSwing`: nothing but on a banner's cloth, which
 *  is loose from its bar down) and its place along the bar. */
function plain(from: THREE.BufferGeometry, cloth: boolean) {
  const g = new THREE.BufferGeometry(), n = from.getAttribute('position').count, swing = new Float32Array(n * 4);
  for (const [name, size] of [['position', 3], ['normal', 3], ['tangent', 4], ['uv', 2]] as const) {
    const a = from.getAttribute(name);
    g.setAttribute(name, new THREE.BufferAttribute(Float32Array.from({ length: n * size }, (_, i) => (a ? a.getComponent(Math.floor(i / size), i % size) : 0)), size));
  }
  const at = g.getAttribute('position');
  if (cloth) for (let i = 0; i < n; i++) { swing[i * 4 + 2] = Math.max(0, -at.getY(i)); swing[i * 4 + 3] = at.getX(i); }
  g.setAttribute('aSwing', new THREE.BufferAttribute(swing, 4));
  g.setIndex([...from.index!.array]);
  return g;
}

const _v = new THREE.Vector3(), _w = new THREE.Vector4();
/** `g` moved by `m`, and the way its cloth swings with it. */
export function moved(g: THREE.BufferGeometry, m: THREE.Matrix4) {
  g.applyMatrix4(m);
  const a = g.getAttribute('aSwing') as THREE.BufferAttribute;
  for (let i = 0; i < a.count; i++) {
    _w.fromBufferAttribute(a, i);
    const far = Math.hypot(_w.x, _w.y, _w.z);
    if (far) { _v.set(_w.x, _w.y, _w.z).transformDirection(m).multiplyScalar(far * m.getMaxScaleOnAxis()); a.setXYZ(i, _v.x, _v.y, _v.z); }
  }
  return g;
}

function made(source: THREE.MeshStandardMaterial, glow: number) {
  const m = new BodyWearNodeMaterial(), { map, normalMap, aoMap, roughnessMap, metalnessMap, emissiveMap } = source;
  Object.assign(m, { name: 'monster-gear', map, normalMap, aoMap, roughnessMap, metalnessMap, emissiveMap, emissiveIntensity: glow, roughness: source.roughness, metalness: source.metalness });
  m.emissive.set(emissiveMap ? '#ffffff' : '#000000');
  // It fills and falls slack, and a ripple runs down it; never back through its own spear.
  const swing = attribute('aSwing', 'vec4') as unknown as Node<'vec4'>, t = uniform(0).onRenderUpdate(() => (worldNow() / 1000) % 1000) as unknown as Node<'float'>, down = length(swing.xyz);
  const blown = sin(t.mul(1.3)).mul(0.12).add(sin(t.mul(3.9).sub(down.mul(7)).add(swing.w.mul(8))).mul(0.13)).add(0.24);
  m.positionNode = positionLocal.add(swing.xyz.mul(blown));
  return m;
}

/** A file of the forge's things. `here` is what has come already, for a first draw that waits for nothing. */
export interface GearFile<Node extends string> { here(): Gear<Node> | null; fetch(): Promise<Gear<Node>> }
function gearFile<Node extends string>(url: string, name: string, glow: number): GearFile<Node> {
  let gear: Gear<Node> | null = null, asked: Promise<Gear<Node>> | null = null;
  return {
    here: () => gear,
    fetch: () => asked ??= import('./modelLoader.ts').then(({ loadModel }) => askAgain(() => loadModel(url))).then(({ scene }) => {
      const shapes: Record<string, THREE.BufferGeometry> = {};
      let from!: THREE.MeshStandardMaterial;
      scene.traverse((o) => {
        if (!o.isMesh) return;
        const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>, node = mesh.name.replace(`${name}-`, '').replace(/_\d+$/, '');
        shapes[node] = plain(mesh.geometry, node === 'cloth'); from = mesh.material;
      });
      return gear = { shapes: shapes as Record<Node, THREE.BufferGeometry>, material: made(from, glow) };
    }).catch((err) => { asked = null; throw err; }),
  };
}
/** Under the bloom's threshold in all but the hottest of a coal: at night it reads, and the eyes still win. */
export const RANK = gearFile<Stuff>(rankUrl, 'rank-gear', 1.35);
/** Over it: what one of these bears is what the player has to answer. */
export const TRAIT = gearFile<TraitThing>(traitUrl, 'rank-trait', 2.3);

/** The things of `file`, once they are here; asked for by the first body that wants them. */
export function useGear<Node extends string>(file: GearFile<Node>, wanted: boolean) {
  const [gear, setGear] = useState(file.here);
  useEffect(() => {
    if (!wanted || gear) return;
    let gone = false;
    file.fetch().then((it) => { if (!gone) setGear(it); }, () => {}); // one with nothing to show for it still fights
    return () => { gone = true; };
  }, [file, wanted, gear]);
  return gear;
}
