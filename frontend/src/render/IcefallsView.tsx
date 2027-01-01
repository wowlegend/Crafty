// The frozen waterfalls round the eye (world/icefalls.ts): found by a worker, the nearest squares of land first, made once and let go far behind. Each is one draw, of
// a sixth of its corners from afar; and what of the near ones is solid (IcefallsGround, in the physics world).
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { getClimateSeed } from '../world/climate.ts';
import { ICE_CELL as CELL } from '../world/icefalls.ts';
import type { AskedIce, FoundIce } from '../world/icefalls.job.ts';
import { bodyInStone, inStone, modelCollider } from '../world/structureColliders.ts';
import { helper, type Helper } from '../utils/helpers.ts';
import { me } from '../net/players.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Point } from '../types/place.ts';
import { iceMaterial } from './iceLook.ts';

/** How far off a square may be, in squares, and when one is let go; metres within which it is drawn whole, throws a shadow, and is solid. */
const REACH = 4, FORGET = 6, WHOLE = 95, CASTS = 130, SOLID = 60;
interface Found { mesh: THREE.Mesh; near: THREE.BufferGeometry; far: THREE.BufferGeometry; solid: THREE.BufferGeometry; foot: THREE.Vector3; reach: number }
/** Those that stand, by their square. */
const here = new Map<string, Found>();

/** So many blocks within so many metres of one that is in the ice are a house, and not the steps of whoever climbs it: a block set at its foot goes through the ice to the land. */
const HOUSE = 30, ROUND_M = 6;
/** Whether players built a house where it would stand, before there was any: one in the rock keeps its rock. */
function builtIn(ice: THREE.BufferGeometry, foot: Point, reach: number) {
  const near: Point[] = [];
  let within = 0;
  for (const [key, block] of useGameStore.getState().worldBlocks) {
    if (block <= 0) continue;
    const [x, y, z] = key.split('_').map(Number) as [number, number, number], at = { x: x + 0.5, y: y + 0.5, z: z + 0.5 };
    if (Math.hypot(at.x - foot.x, at.z - foot.z) < reach + ROUND_M) near.push(at);
  }
  return near.length >= HOUSE && near.some((at) => Math.hypot(at.x - foot.x, at.z - foot.z) < reach && inStone(ice, [foot.x, foot.y, foot.z], 0, at)
    && ++within > 2 && near.filter((b) => Math.hypot(at.x - b.x, at.y - b.y, at.z - b.z) < ROUND_M).length >= HOUSE);
}

export function IcefallsView() {
  const group = useRef<THREE.Group>(null);
  const kit = useMemo(() => ({ ice: iceMaterial(), seed: NaN, known: new Set<string>(), worker: null as Helper | null, looking: false, cx: NaN, cz: NaN }), []);
  const drop = (key: string) => { const f = here.get(key); if (f) { f.mesh.removeFromParent(); f.mesh.dispose(); for (const g of [f.near, f.far, f.solid]) g.dispose(); here.delete(key); } kit.known.delete(key); };
  const rest = () => { kit.worker?.terminate(); kit.worker = null; kit.looking = false; kit.cx = NaN; };
  const clear = () => { rest(); for (const key of [...kit.known]) drop(key); };
  useEffect(() => () => { clear(); kit.ice.dispose(); }, [kit]);

  const look = (all: THREE.Group, square: AskedIce) => {
    const worker = kit.worker ??= helper('icefalls');
    kit.looking = true;
    worker.onmessage = ({ data: { seed, cx, cz, fall } }: MessageEvent<FoundIce>) => {
      if (seed !== kit.seed) return;
      kit.looking = false;
      kit.known.add(`${cx}_${cz}`);
      if (!fall) return;
      const { shape, icefall: { foot } } = fall, near = new THREE.BufferGeometry(), far = new THREE.BufferGeometry(), solid = new THREE.BufferGeometry();
      for (const [name, numbers, size] of [['position', shape.position, 3], ['normal', shape.normal, 3], ['ice', shape.ice, 4]] as const) { const a = new THREE.BufferAttribute(numbers, size); near.setAttribute(name, a); far.setAttribute(name, a); }
      near.setIndex(new THREE.BufferAttribute(shape.index, 1)); far.setIndex(new THREE.BufferAttribute(shape.far, 1));
      near.boundingSphere = far.boundingSphere = new THREE.Sphere(new THREE.Vector3(), shape.reach + 1);
      solid.setAttribute('position', new THREE.BufferAttribute(shape.solid.position, 3)); solid.setIndex(new THREE.BufferAttribute(shape.solid.index, 1));
      if (builtIn(solid, foot, shape.reach)) { for (const g of [near, far, solid]) g.dispose(); return; }
      const mesh = new THREE.Mesh(far, kit.ice);
      mesh.name = 'icefall'; mesh.position.set(foot.x, foot.y, foot.z); mesh.receiveShadow = true;
      here.set(`${cx}_${cz}`, { mesh, near, far, solid, foot: mesh.position, reach: shape.reach });
      all.add(mesh);
    };
    worker.postMessage(square);
  };

  useFrame(({ camera }) => {
    const all = group.current, seed = getClimateSeed();
    if (!all || seed == null) return;
    if (kit.seed !== +seed) { clear(); kit.seed = +seed; }
    const { x, z } = camera.position, cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    if (!kit.looking && (cx !== kit.cx || cz !== kit.cz)) {
      let best = Infinity, bx = 0, bz = 0;
      for (let i = -REACH; i <= REACH; i++) for (let j = -REACH; j <= REACH; j++) {
        const d = Math.hypot((cx + i + 0.5) * CELL - x, (cz + j + 0.5) * CELL - z);
        if (d < best && !kit.known.has(`${cx + i}_${cz + j}`)) { best = d; bx = cx + i; bz = cz + j; }
      }
      if (best < Infinity && typeof Worker !== 'undefined') look(all, { seed: kit.seed, cx: bx, cz: bz }); else { rest(); kit.cx = cx; kit.cz = cz; }
      for (const key of [...kit.known]) { const [a, b] = key.split('_').map(Number) as [number, number]; if (Math.max(Math.abs(a - cx), Math.abs(b - cz)) > FORGET) drop(key); }
    }
    for (const f of here.values()) {
      const d = f.foot.distanceTo(camera.position) - f.reach;
      f.mesh.geometry = d < WHOLE ? f.near : f.far;
      f.mesh.castShadow = d < CASTS;
    }
  });
  return <group ref={group} name="icefalls" />;
}

/** What of them is solid, near the hero. */
export function IcefallsGround() {
  const { world, rapier } = useRapier(), walls = useMemo(() => new Map<string, { of: Found; wall: ReturnType<typeof modelCollider> }>(), []), asked = useRef(0);
  const open = (key: string) => { const it = walls.get(key); if (it && world.getCollider(it.wall.handle)) world.removeCollider(it.wall, false); walls.delete(key); };
  useEffect(() => () => { for (const key of [...walls.keys()]) open(key); }, [world]);
  useFrame(() => {
    if (asked.current++ % 15) return;
    const eye = me();
    for (const [key, it] of walls) if (here.get(key) !== it.of || it.of.foot.distanceTo(eye) - it.of.reach > SOLID + 15) open(key);
    for (const [key, f] of here) {
      if (walls.has(key) || f.foot.distanceTo(eye) - f.reach > SOLID) continue;
      const at = f.foot.toArray();
      // Whoever a save put inside it walks out first.
      if (!bodyInStone(f.solid, at, 0, eye)) walls.set(key, { of: f, wall: modelCollider(world, rapier, f.solid, at, 0) });
    }
  });
  return null;
}
