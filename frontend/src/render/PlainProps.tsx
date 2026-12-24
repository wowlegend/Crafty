import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { loadedCover } from '../world/loadedCover.ts';
import { COVER_KIND, PROP_STRIDE, type CoverName } from '../world/coverKinds.ts';
import { coverModel } from './coverModels.ts';
import { seeThrough } from './seeThrough.ts';

// The WebGL fallback's stones, logs, bushes and cacti: the light models, plain lit, standing still. A cactus and a
// boulder stop a body, so they must be seen under either renderer; the small things are left out.
const KINDS: readonly CoverName[] = ['saguaro', 'boulderA', 'boulderB', 'log', 'stump', 'bush', 'slab', 'barrel'];
const CAPACITY = 400;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _y = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

export function PlainProps() {
  const { meshes, material } = useMemo(() => {
    const material = seeThrough(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), true);
    const meshes = KINDS.map((name) => {
      const { far } = coverModel(name);
      const rgb = new Float32Array((far.color.length / 4) * 3);
      for (let i = 0; i < rgb.length / 3; i++) rgb.set(far.color.subarray(i * 4, i * 4 + 3), i * 3);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(far.position, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(far.normal, 3));
      g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
      g.setIndex(new THREE.BufferAttribute(far.index, 1));
      const mesh = new THREE.InstancedMesh(g, material, CAPACITY);
      mesh.name = `plain-${name}`;
      mesh.frustumCulled = false;
      mesh.count = 0;
      return mesh;
    });
    return { meshes, material };
  }, []);
  const seen = useMemo(() => ({ version: -1 }), []);
  useEffect(() => () => { for (const m of meshes) { m.geometry.dispose(); m.dispose(); } material.dispose(); }, [meshes, material]);
  useFrame(() => {
    if (seen.version === loadedCover.version) return;
    seen.version = loadedCover.version;
    meshes.forEach((mesh, i) => {
      const k = COVER_KIND[KINDS[i]];
      let n = 0;
      for (const { props } of loadedCover.chunks.values()) {
        for (let j = props.starts[k]; j < props.starts[k + 1] && n < CAPACITY; j++, n++) {
          const o = j * PROP_STRIDE, d = props.data;
          _n.set(d[o + 5], Math.sqrt(Math.max(1 - d[o + 5] ** 2 - d[o + 6] ** 2, 0.05)), d[o + 6]);
          _q.setFromUnitVectors(UP, _n.normalize()).multiply(_y.setFromAxisAngle(UP, d[o + 4]));
          mesh.setMatrixAt(n, _m.compose(_p.set(d[o], d[o + 1], d[o + 2]), _q, _s.setScalar(d[o + 3])));
          mesh.setColorAt(n, _c.setRGB(d[o + 8], d[o + 9], d[o + 10]));
        }
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
  });
  return meshes.map((m) => <primitive key={m.name} object={m} />);
}
