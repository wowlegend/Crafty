// The water and the walls of the terraced fields near the eye (world/terraces.ts): two draws for each hillside of them, and nothing where there is none.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getClimateSeed } from '../world/climate.ts';
import { REACH } from '../world/terraces.ts';
import type { AskedFields, FieldsThere } from '../world/fields.job.ts';
import { helper, type Helper } from '../utils/helpers.ts';
import { fieldWall, fieldWater } from './fieldLook.ts';
import type { Tier } from './tierGovernor.ts';

/** How far off they are drawn, metres, and how far one goes before they are asked for again. */
const FAR = 760, STEP = 160;
/** From farther than this from their edge the walls are a sixth of their triangles, metres. */
const WHOLE = { low: 90, med: 160, high: 260 } as const;

const shape = (data: Record<string, readonly [Float32Array, number]>, index: Uint32Array) => {
  const g = new THREE.BufferGeometry();
  for (const [name, [numbers, size]] of Object.entries(data)) g.setAttribute(name, new THREE.BufferAttribute(numbers, size));
  g.setIndex(new THREE.BufferAttribute(index, 1)); g.computeBoundingSphere();
  return g;
};

export function FieldsView({ tier }: { tier: Tier }) {
  const group = useRef<THREE.Group>(null), look = useMemo(() => fieldWater(tier), [tier]), stone = useMemo(() => fieldWall(tier), [tier]);
  const kit = useMemo(() => ({ seed: NaN, x: NaN, z: NaN, worker: null as Helper | null, here: new Map<string, { group: THREE.Group; water: THREE.Mesh; walls: THREE.Mesh; near: THREE.BufferGeometry; far: THREE.BufferGeometry }>() }), []);
  const drop = (key: string) => { const f = kit.here.get(key)!; f.group.removeFromParent(); for (const g of [f.water.geometry, f.near, f.far]) g.dispose(); kit.here.delete(key); };
  useEffect(() => { for (const f of kit.here.values()) { f.water.material = look; f.walls.material = stone; } return () => { look.dispose(); stone.dispose(); }; }, [kit, look, stone]);
  useEffect(() => () => { kit.worker?.terminate(); kit.worker = null; kit.x = NaN; for (const key of [...kit.here.keys()]) drop(key); }, [kit]);

  useFrame(({ camera }) => {
    const seed = getClimateSeed(), { x, z } = camera.position;
    if (seed == null || !group.current || typeof Worker === 'undefined') return;
    for (const { group: { position: at }, walls, near, far } of kit.here.values()) walls.geometry = Math.hypot(x - at.x, z - at.z) - REACH < WHOLE[tier] ? near : far;
    if (kit.seed === +seed && Math.hypot(x - kit.x, z - kit.z) < STEP) return;
    if (kit.seed !== +seed) for (const key of [...kit.here.keys()]) drop(key);
    Object.assign(kit, { seed: +seed, x, z });
    const worker = kit.worker ??= helper('fields');
    worker.onmessage = ({ data: { seed: of, fields } }: MessageEvent<FieldsThere>) => {
      if (of !== kit.seed) return;
      for (const key of [...kit.here.keys()]) if (!fields.some((f) => f.key === key)) drop(key);
      for (const f of fields) if (!kit.here.has(f.key)) {
        const water = new THREE.Mesh(shape({ position: [f.position, 3], own: [f.own, 4] }, f.index), look), near = shape({ position: [f.walls.position, 3], normal: [f.walls.normal, 3], own: [f.walls.own, 4] }, f.walls.index), far = new THREE.BufferGeometry(), walls = new THREE.Mesh(near, stone);
        for (const [name, a] of Object.entries(near.attributes)) far.setAttribute(name, a);
        far.setIndex(new THREE.BufferAttribute(f.walls.far, 1)); far.boundingSphere = near.boundingSphere;
        water.name = 'field water'; water.renderOrder = 1; walls.name = 'field walls'; walls.receiveShadow = true;
        const both = new THREE.Group().add(water, walls);
        both.position.set(f.x, f.y, f.z);
        kit.here.set(f.key, { group: both, water, walls, near, far }); group.current?.add(both);
      }
    };
    worker.postMessage({ seed: +seed, x: Math.round(x / STEP) * STEP, z: Math.round(z / STEP) * STEP, m: FAR } satisfies AskedFields);
  });
  return <group ref={group} name="fields" />;
}
