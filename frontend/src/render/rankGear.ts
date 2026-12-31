// rankGear.ts: the things a rank is made of, cut in the forge (scripts/art/forge/arms/rank_gear.py): a horn of live coal, blood turned to crystal, a
// captain's banner. One file and one material for them all, asked for when the first body with a rank stands.
import * as THREE from 'three';
import { attribute, length, positionLocal, sin, uniform } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { askAgain } from '../utils/askAgain.ts';
import { worldNow } from '../game/worldClock.ts';
import { BodyWearNodeMaterial } from './mobNodeMaterials.ts';
import type { Stuff } from './rankPieces.ts';
import url from './models/rank-gear.glb?url';

export interface RankGear { shapes: Readonly<Record<Stuff, THREE.BufferGeometry>>; material: BodyWearNodeMaterial }

/** Under the bloom's threshold in all but the hottest of a coal: at night it reads, and the eyes still win. */
const GLOW = 1.35;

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

function made(source: THREE.MeshStandardMaterial) {
  const m = new BodyWearNodeMaterial(), { map, normalMap, aoMap, roughnessMap, metalnessMap, emissiveMap } = source;
  Object.assign(m, { name: 'rank-gear', map, normalMap, aoMap, roughnessMap, metalnessMap, emissiveMap, emissiveIntensity: GLOW, roughness: source.roughness, metalness: source.metalness });
  m.emissive.set(emissiveMap ? '#ffffff' : '#000000');
  // It fills and falls slack, and a ripple runs down it; never back through its own spear.
  const swing = attribute('aSwing', 'vec4') as unknown as Node<'vec4'>, t = uniform(0).onRenderUpdate(() => (worldNow() / 1000) % 1000) as unknown as Node<'float'>, down = length(swing.xyz);
  const blown = sin(t.mul(1.3)).mul(0.12).add(sin(t.mul(3.9).sub(down.mul(7)).add(swing.w.mul(8))).mul(0.13)).add(0.24);
  m.positionNode = positionLocal.add(swing.xyz.mul(blown));
  return m;
}

let gear: RankGear | null = null, asked: Promise<RankGear> | null = null;
/** What is here already, for a first draw that waits for nothing. */
export const rankGear = () => gear;
export function fetchRankGear(): Promise<RankGear> {
  return asked ??= import('./modelLoader.ts').then(({ loadModel }) => askAgain(() => loadModel(url))).then(({ scene }) => {
    const shapes: Record<string, THREE.BufferGeometry> = {};
    let from!: THREE.MeshStandardMaterial;
    scene.traverse((o) => {
      if (!o.isMesh) return;
      const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>, stuff = mesh.name.replace(/^rank-gear-/, '').replace(/_\d+$/, '');
      shapes[stuff] = plain(mesh.geometry, stuff === 'cloth'); from = mesh.material;
    });
    return gear = { shapes: shapes as Record<Stuff, THREE.BufferGeometry>, material: made(from) };
  }).catch((err) => { asked = null; throw err; });
}
