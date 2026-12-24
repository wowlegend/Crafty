import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CHUNK_SIZE } from '../../world/chunkLayout.ts';
import { loadedOre } from '../../world/caves/loadedOre.ts';
import { ORE_ID, SPOT, cellHash } from '../../world/caves/ore.ts';
import { struck } from '../../world/caves/strike.ts';
import { oreShape } from './oreShapes.ts';
import { createOreMaterial, oreTime } from './oreMaterial.ts';

// The ore that stands out of the walls, drawn: one instanced mesh a kind, listed again when a chunk comes or goes. Only what is within SEEN is
// drawn, and none of it asks for a light: it glows by itself, and the wall round it was lit with the land (world/caves/light.ts).

const KINDS = Object.values(ORE_ID), SEEN = 72, MOST = 256;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _turn = new THREE.Quaternion(), _at = new THREE.Vector3(), _way = new THREE.Vector3(), _size = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

interface Placed { mesh: THREE.InstancedMesh; hit: THREE.InstancedBufferAttribute; /** Each one's name, `x_y_z` of its cell, and where it stands. */ names: string[]; rest: THREE.Matrix4[] }

export default function OreField() {
  const material = useMemo(() => createOreMaterial(), []);
  const placed = useMemo(() => KINDS.map((kind): Placed => {
    const geometry = oreShape(kind).clone(), hit = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 2), 2).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('iHit', hit);
    const mesh = new THREE.InstancedMesh(geometry, material, MOST);
    mesh.name = `ore-${kind}`;
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    return { mesh, hit, names: [], rest: [] };
  }), [material]);
  const held = useMemo(() => ({ version: -1, at: new THREE.Vector3(Infinity, 0, 0), shaking: false }), []);
  useEffect(() => () => { for (const { mesh } of placed) { mesh.dispose(); mesh.geometry.dispose(); } material.dispose(); }, [placed, material]);

  useFrame(({ camera, clock }) => {
    oreTime.value = clock.elapsedTime;
    if (held.version !== loadedOre.version || held.at.distanceToSquared(camera.position) > 64) {
      held.version = loadedOre.version;
      held.at.copy(camera.position);
      for (const p of placed) { p.names.length = 0; p.mesh.count = 0; }
      for (const [key, spots] of loadedOre.chunks) {
        const [cx, cz] = key.split('_').map(Number), x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
        if (Math.hypot(x0 + 8 - held.at.x, z0 + 8 - held.at.z) > SEEN + 12) continue;
        for (let o = 0; o < spots.length; o += SPOT) {
          const p = placed[spots[o + 6] - KINDS[0]], n = p.mesh.count, cell = spots[o + 7];
          if (n >= MOST) continue;
          const x = x0 + (cell % CHUNK_SIZE), z = z0 + (Math.floor(cell / CHUNK_SIZE) % CHUNK_SIZE), y = Math.floor(cell / (CHUNK_SIZE * CHUNK_SIZE)), roll = cellHash(x, y, z, 5);
          // Out of the wall, and a little up, as it would grow.
          _way.set(spots[o + 3], spots[o + 4] + 0.22, spots[o + 5]).normalize();
          _q.setFromUnitVectors(UP, _way).multiply(_turn.setFromAxisAngle(UP, roll * 6.283));
          _m.compose(_at.set(x0 + spots[o], spots[o + 1], z0 + spots[o + 2]).addScaledVector(_way, -0.07), _q, _size.setScalar(spots[o + 8]));
          (p.rest[n] ??= new THREE.Matrix4()).copy(_m);
          p.names[n] = `${x}_${y}_${z}`;
          p.mesh.setMatrixAt(n, _m);
          p.hit.setXY(n, 0, roll * 6.283);
          p.mesh.count = n + 1;
        }
      }
      for (const { mesh, hit } of placed) { mesh.instanceMatrix.needsUpdate = true; hit.needsUpdate = true; }
    }
    // What was struck shivers where it stands, and flares.
    if (!struck.size && !held.shaking) return;
    held.shaking = struck.size > 0;
    const now = performance.now();
    for (const p of placed) {
      let any = false;
      for (let n = 0; n < p.mesh.count; n++) {
        const blow = struck.get(p.names[n]);
        if (blow === undefined) { if (p.hit.getX(n) !== 0) { p.hit.setX(n, 0); p.mesh.setMatrixAt(n, p.rest[n]); any = true; } continue; }
        const age = (now - blow) / 260, k = age >= 1 ? 0 : (1 - age) ** 2;
        if (age >= 1) struck.delete(p.names[n]);
        p.hit.setX(n, k);
        _q.setFromAxisAngle(_at.set(Math.sin(n * 7), 0.3, Math.cos(n * 7)).normalize(), Math.sin(age * 26) * k * 0.16);
        p.mesh.setMatrixAt(n, _m.compose(_at.set(0, 0, 0), _q, _size.set(1 + k * 0.1, 1 - k * 0.12, 1 + k * 0.1)).premultiply(p.rest[n]));
        any = true;
      }
      if (any) { p.mesh.instanceMatrix.needsUpdate = true; p.hit.needsUpdate = true; }
    }
  });
  return placed.map(({ mesh }) => <primitive key={mesh.name} object={mesh} dispose={null} />);
}
