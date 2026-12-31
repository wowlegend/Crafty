// DriftStones.tsx: under the near moon (law.ts) what is loose comes off the ground: stones of every size rise out of the grass, turning slowly, hang for a while over it, and
// crumble away on their way up as others rise. They stay about whoever is walking there. Nothing touches them.
import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { abs, normalLocal, positionGeometry, pow, texture, varying, vec3 } from 'three/tsl';
import { worldDelta } from '../game/worldClock.ts';
import { photograph } from '../render/surface.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { seeded, smoothstep } from '../utils/maths.ts';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceBlockUnderfoot } from './climate.ts';
import { lawOf } from './law.ts';

const MOST = 130, NEAR_M = 5, FAR_M = 62;
/** None rises among the village's houses, so far from its middle, metres. */
const HOME_M = 36;

/** A stone a metre across, broken along flat faces and worn at its corners. */
function stone() {
  const g = mergeVertices(new THREE.IcosahedronGeometry(0.5, 6).deleteAttribute('uv').deleteAttribute('normal')), at = g.getAttribute('position'), roll = seeded(77), v = new THREE.Vector3();
  const cuts = Array.from({ length: 13 }, () => ({ n: new THREE.Vector3(roll() - 0.5, roll() - 0.5, roll() - 0.5).normalize(), d: 0.27 + roll() * 0.13 }));
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i);
    for (const { n, d } of cuts) { const over = v.dot(n) - d; if (over > 0) v.addScaledVector(n, -over * 0.93); }
    v.multiplyScalar(1 + 0.03 * Math.sin(v.x * 21 + v.y * 13) * Math.sin(v.z * 19 - v.y * 7));
    at.setXYZ(i, v.x, v.y * 0.82, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function dressed() {
  const m = new MeshStandardNodeMaterial({ roughness: 0.93, metalness: 0 });
  m.name = 'drifting stone';
  const p = varying(positionGeometry).mul(0.6), w = pow(abs(varying(normalLocal)), vec3(4)).toVar(), of = photograph('rock.color', true);
  m.colorNode = texture(of, p.zy).rgb.mul(w.x).add(texture(of, p.xz).rgb.mul(w.y)).add(texture(of, p.xy).rgb.mul(w.z)).div(w.x.add(w.y).add(w.z)).mul(1.5);
  return m;
}

interface Drift { x: number; z: number; from: number; high: number; size: number; t: number; lasts: number; spin: THREE.Quaternion; axis: THREE.Vector3; turn: number; there: boolean }

function Drifting() {
  const { mesh, all, roll } = useMemo(() => {
    const roll = seeded(9), mesh = new THREE.InstancedMesh(stone(), dressed(), MOST);
    mesh.name = 'drifting stones'; mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    const all: Drift[] = Array.from({ length: MOST }, () => ({ x: Infinity, z: 0, from: 0, high: 0, size: 0, t: 0, lasts: 1, spin: new THREE.Quaternion().random(), axis: new THREE.Vector3(roll() - 0.5, roll() - 0.5, roll() - 0.5).normalize(), turn: 0.05 + roll() * 0.3, there: false }));
    return { mesh, all, roll };
  }, []);
  const o = useMemo(() => ({ at: new THREE.Vector3(), scale: new THREE.Vector3(), turn: new THREE.Quaternion(), m: new THREE.Matrix4(), begun: false }), []);
  useFrame(({ camera }, frameDelta) => {
    const dt = worldDelta(frameDelta), eye = camera.position; let looked = o.begun ? 3 : MOST; // so many asks of the ground a frame
    all.forEach((d, i) => {
      d.t += dt;
      if ((d.t >= d.lasts || Math.hypot(d.x - eye.x, d.z - eye.z) > FAR_M * 1.25) && looked > 0) {
        looked--;
        const a = roll() * Math.PI * 2, r = NEAR_M + Math.sqrt(roll()) * (FAR_M - NEAR_M), s = roll();
        d.x = eye.x + Math.sin(a) * r; d.z = eye.z + Math.cos(a) * r;
        const { groundY, isWater } = surfaceBlockUnderfoot(d.x, d.z);
        // Nor out of a house, a tree or what somebody built.
        d.there = !isWater && Math.hypot(d.x, d.z) > HOME_M && (useGameStore.getState().getMobGroundLevel?.(d.x, d.z) ?? groundY) < groundY + 1.2; d.from = groundY; d.size = s > 0.9 ? 0.9 + roll() * 1.9 : 0.09 + s * s * 0.75; d.high = (1.2 + roll() * 9) * (1 + d.size); d.lasts = 26 + roll() * 50; d.t = o.begun ? 0 : roll() * d.lasts;
      }
      const k = d.t / d.lasts, size = d.there ? d.size * smoothstep(0, 0.03, k) * (1 - smoothstep(0.86, 1, k)) : 0;
      o.at.set(d.x, d.from - d.size * 0.5 + d.high * (1 - (1 - Math.min(1, k * 1.15)) ** 2) + Math.sin(d.t * 0.5 + i) * 0.09, d.z);
      d.spin.multiply(o.turn.setFromAxisAngle(d.axis, d.turn * dt * smoothstep(0.02, 0.2, k)));
      mesh.setMatrixAt(i, o.m.compose(o.at, d.spin, o.scale.setScalar(size)));
    });
    o.begun = true; mesh.instanceMatrix.needsUpdate = true;
  });
  return <primitive object={mesh} />;
}
export function DriftStones() {
  return useGameStore((s) => lawOf(s.worldSeed) === 'moon') ? <Drifting /> : null;
}
