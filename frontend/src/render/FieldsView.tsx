// The water and the walls of the terraced fields near the eye (world/terraces.ts): two draws for each hillside of them, and nothing where there is none.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getClimateSeed } from '../world/climate.ts';
import type { AskedFields, FieldsThere, FieldWater } from '../world/fields.job.ts';
import { REACH } from '../world/terraces.ts';
import { anyPlayerWithin } from '../net/players.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { helper, type Helper } from '../utils/helpers.ts';
import { fieldWall, fieldWater } from './fieldLook.ts';
import type { Tier } from './tierGovernor.ts';

/** How far off they are drawn, metres, and how far one goes before they are asked for again. */
const FAR = 760, STEP = 160;
/** From farther than this from their edge the walls are a sixth of their triangles, metres. */
const WHOLE = { low: 90, med: 160, high: 260 } as const;
/** How many frames lie between two looks at what was dug in them. */
const LOOKS = 30;
type Blocks = ReadonlyMap<string, number>;
interface Hillside { group: THREE.Group; water: THREE.Mesh; walls: THREE.Mesh; near: THREE.BufferGeometry; far: THREE.BufferGeometry; /** Its middle, the lowest field's height with it. */ at: THREE.Vector3; /** The edits it was last looked over for, and the cells it is drawn without. */ blocks: Blocks | null; dug: string }
/** The cells that players left as air in the hillside about `at`, from its lowest field up. */
function dugIn({ x, y, z }: THREE.Vector3, blocks: Blocks) {
  const out: string[] = [];
  for (const [key, block] of blocks) {
    if (block !== 0 || Math.abs(parseInt(key, 10) - x) > REACH) continue; // a cell's name begins with its x
    const [, b, c] = key.split('_').map(Number) as [number, number, number];
    if (Math.abs(c - z) <= REACH && b > y - 4) out.push(key);
  }
  return out;
}

const shape = (data: Record<string, readonly [Float32Array, number]>, index: Uint32Array) => {
  const g = new THREE.BufferGeometry();
  for (const [name, [numbers, size]] of Object.entries(data)) g.setAttribute(name, new THREE.BufferAttribute(numbers, size));
  g.setIndex(new THREE.BufferAttribute(index, 1)); g.computeBoundingSphere();
  return g;
};

export function FieldsView({ tier }: { tier: Tier }) {
  const group = useRef<THREE.Group>(null), look = useMemo(() => fieldWater(tier), [tier]), stone = useMemo(() => fieldWall(tier), [tier]);
  const kit = useMemo(() => ({ seed: NaN, x: NaN, z: NaN, looks: 0, worker: null as Helper | null, here: new Map<string, Hillside>() }), []);
  const drop = (key: string) => { const f = kit.here.get(key)!; f.group.removeFromParent(); for (const g of [f.water.geometry, f.near, f.far]) g.dispose(); for (const m of [f.water, f.walls]) m.dispose(); kit.here.delete(key); };
  useEffect(() => { for (const f of kit.here.values()) { f.water.material = look; f.walls.material = stone; } return () => { look.dispose(); stone.dispose(); }; }, [kit, look, stone]);
  useEffect(() => () => { kit.worker?.terminate(); kit.worker = null; kit.x = NaN; for (const key of [...kit.here.keys()]) drop(key); }, [kit]);
  const stand = (f: FieldWater, blocks: Blocks | null, dug: string) => {
    const water = new THREE.Mesh(shape({ position: [f.position, 3], own: [f.own, 4] }, f.index), look), near = shape({ position: [f.walls.position, 3], normal: [f.walls.normal, 3], own: [f.walls.own, 4] }, f.walls.index), far = new THREE.BufferGeometry(), walls = new THREE.Mesh(near, stone);
    for (const [name, a] of Object.entries(near.attributes)) far.setAttribute(name, a);
    far.setIndex(new THREE.BufferAttribute(f.walls.far, 1)); far.boundingSphere = near.boundingSphere;
    water.name = 'field water'; water.renderOrder = 1; walls.name = 'field walls'; walls.receiveShadow = true;
    const both = new THREE.Group().add(water, walls);
    both.position.set(f.x, f.y, f.z);
    kit.here.set(f.key, { group: both, water, walls, near, far, at: both.position, blocks, dug }); group.current?.add(both);
  };
  const ask = (asked: AskedFields) => {
    const worker = kit.worker ??= helper('fields');
    worker.onmessage = ({ data: { seed: of, fields, dug } }: MessageEvent<FieldsThere>) => {
      if (of !== kit.seed) return;
      if (dug) {
        // One that is here already, without what was dug in it; more may have been dug since.
        for (const f of fields) { const was = kit.here.get(f.key); if (was?.dug === dug.join()) { drop(f.key); stand(f, was.blocks, was.dug); } }
        return;
      }
      for (const key of [...kit.here.keys()]) if (!fields.some((f) => f.key === key)) drop(key);
      for (const f of fields) if (!kit.here.has(f.key)) stand(f, null, '');
    };
    worker.postMessage(asked);
  };

  useFrame(({ camera }) => {
    const seed = getClimateSeed(), { x, z } = camera.position;
    if (seed == null || !group.current || typeof Worker === 'undefined') return;
    for (const { at, walls, near, far } of kit.here.values()) walls.geometry = Math.hypot(x - at.x, z - at.z) - REACH < WHOLE[tier] ? near : far;
    if (kit.seed !== +seed || !(Math.hypot(x - kit.x, z - kit.z) < STEP)) {
      if (kit.seed !== +seed) for (const key of [...kit.here.keys()]) drop(key);
      Object.assign(kit, { seed: +seed, x, z });
      ask({ seed: +seed, x: Math.round(x / STEP) * STEP, z: Math.round(z / STEP) * STEP, m: FAR });
    }
    // Whoever is among them may dig there: what hung over the hole goes, a part of a second behind the earth.
    if (kit.looks++ % LOOKS) return;
    const { worldBlocks } = useGameStore.getState();
    for (const f of kit.here.values()) {
      if (f.blocks === worldBlocks || !anyPlayerWithin(f.at.x, f.at.z, REACH)) continue;
      f.blocks = worldBlocks;
      const dug = dugIn(f.at, worldBlocks), told = dug.join();
      if (told === f.dug) continue;
      f.dug = told;
      ask({ seed: kit.seed, x: f.at.x, z: f.at.z, m: 1, dug });
    }
  });
  return <group ref={group} name="fields" />;
}
