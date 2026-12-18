// ImpactPools.jsx — the ground's half of a spell's contact (render/impactGrammar.js): two instanced draws, the marks
// (scorch, frost, violet scorch or void, and the ring that runs out over the ground) and the debris cubes. Each mesh is
// hidden while it holds nothing live, so an idle world pays no draw for either. The pools are module state, so the
// spell system spawns into them from its own handler with no React state and no re-render; the meshes read them each
// frame. Lazy with the spell chunk (render/spellVfx.jsx), mounted inside EnhancedMagicSystem's group.
import React, { useMemo, useEffect, useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { makeSeededRandom } from '../devtest/captureMode';
import {
  MARK_CAP, DEBRIS_CAP, impactOf, makePool, poolAlloc, poolWrite, poolLive, markAlpha, ringAt, markFloorY,
  debrisLaunch, debrisPose,
} from './impactGrammar.js';
import { makeImpactMarkMaterial } from './impactMarkMaterial.js';

// A staged cast (the lookbook's, frozen at world delta 0) shows its impact this far into its life, the ring half run
// and the debris in the air, rather than at its first frame, where the debris sits inside the hit.
export const STAGED_IMPACT_AGE_MS = 220;

const marks = makePool(MARK_CAP);
const markData = Array.from({ length: MARK_CAP }, () => ({ x: 0, y: 0, z: 0, ring: false, size: 1, seed: 0, color: new THREE.Color() }));
const debris = makePool(DEBRIS_CAP);
const debrisData = Array.from({ length: DEBRIS_CAP }, () => ({ d: null, x: 0, y: 0, z: 0, floorY: 0, color: new THREE.Color() }));
let now = 0;
let seq = 0;

/** @internal Tests only: empty both pools and rewind their clock. */
export function resetImpactPools() {
  marks.born.fill(-Infinity);
  debris.born.fill(-Infinity);
  now = 0;
  seq = 0;
}

/** Live marks and debris now (the DEV read the e2e drives, and the pools' own visibility). */
export function impactPoolsLive() {
  return { marks: poolLive(marks, now), debris: poolLive(debris, now) };
}

/** The pools' clock. EnhancedMagicSystem drives it with its own frame delta, which is the world's and 0 in capture. */
export function advanceImpactPools(ms) { now += ms; }

/** @internal Tests only: the live marks and rings, where they lie. */
export function markSnapshot() {
  const out = [];
  for (let i = 0; i < MARK_CAP; i++) if (now < marks.born[i] + marks.life[i]) out.push({ x: markData[i].x, y: markData[i].y, z: markData[i].z, ring: markData[i].ring });
  return out;
}

/** @internal Tests only: the live debris launches. */
export function debrisSnapshot() {
  const out = [];
  for (let i = 0; i < DEBRIS_CAP; i++) if (now < debris.born[i] + debris.life[i]) out.push({ ...debrisData[i].d });
  return out;
}

/**
 * An impact of `element` at `position` ({ x, y, z }): its mark and ring on the floor under it (none where the floor is
 * more than MARK_MAX_DROP below, impactGrammar.js) and its debris thrown from it. `getMobFloor` is the store's.
 * Velocities come from a stream seeded by the impact's count and element, never Math.random.
 */
export function spawnImpact(position, element, getMobFloor) {
  const g = impactOf(element);
  const born = now;
  const rnd = makeSeededRandom(`impact-${seq++}-${element}`);
  const { x, y, z } = position;
  const markY = markFloorY(getMobFloor, x, y, z);
  if (markY !== null) {
    const [m, r] = poolAlloc(marks, 2, now);
    poolWrite(marks, m, born, g.markMs);
    Object.assign(markData[m], { x, y: markY, z, ring: false, size: g.markSize, seed: rnd() });
    markData[m].color.set(g.markColor);
    poolWrite(marks, r, born, g.ringMs);
    Object.assign(markData[r], { x, y: markY + 0.005, z, ring: true, size: g.ringSize, seed: 0 });
    markData[r].color.set(g.ringColor);
  }
  const launch = debrisLaunch(rnd, g.debris);
  const slots = poolAlloc(debris, launch.length, now);
  const floorY = markY !== null ? markY - 0.01 : y - 50;
  slots.forEach((s, i) => {
    poolWrite(debris, s, born, launch[i].ms);
    Object.assign(debrisData[s], { d: launch[i], x, y, z, floorY });
    debrisData[s].color.set(g.debris.colors[launch[i].color]);
  });
  return { mark: markY !== null, debris: slots.length };
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _pose = { x: 0, y: 0, z: 0, rx: 0, ry: 0, scale: 0 };
const _ring = { radius: 0, alpha: 0 };
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

export function ImpactPools() {
  const markRef = useRef(null);
  const debrisRef = useRef(null);
  const markGeo = useMemo(() => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), []);
  const markMat = useMemo(() => makeImpactMarkMaterial(), []);
  const debrisGeo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  // Debris is matter, not light: lit flat colour under the scene's sun, no glow.
  const debrisMat = useMemo(() => new THREE.MeshLambertMaterial({ color: '#ffffff' }), []);
  const attrs = useMemo(() => ({
    mark: new THREE.InstancedBufferAttribute(new Float32Array(MARK_CAP * 4), 4).setUsage(THREE.DynamicDrawUsage),
    tint: new THREE.InstancedBufferAttribute(new Float32Array(MARK_CAP * 3), 3).setUsage(THREE.DynamicDrawUsage),
  }), []);

  useLayoutEffect(() => {
    markGeo.setAttribute('aMark', attrs.mark);
    markGeo.setAttribute('aTint', attrs.tint);
    for (const mesh of [markRef.current, debrisRef.current]) {
      if (!mesh) continue;
      for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, ZERO);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.visible = false;
    }
    const d = debrisRef.current;
    if (d) for (let i = 0; i < DEBRIS_CAP; i++) d.setColorAt(i, _c.set('#ffffff'));
  }, [markGeo, attrs]);

  useEffect(() => () => { markGeo.dispose(); markMat.dispose(); debrisGeo.dispose(); debrisMat.dispose(); },
    [markGeo, markMat, debrisGeo, debrisMat]);

  useFrame(() => {
    const mm = markRef.current;
    const dm = debrisRef.current;
    if (mm) {
      const live = poolLive(marks, now);
      mm.visible = live > 0;
      if (live > 0) {
        const a = attrs.mark.array;
        const t = attrs.tint.array;
        for (let i = 0; i < MARK_CAP; i++) {
          const age = now - marks.born[i];
          const md = markData[i];
          let alpha = 0;
          let radius = 0;
          if (age < marks.life[i]) {
            if (md.ring) { ringAt(age, marks.life[i], _ring); alpha = _ring.alpha; radius = _ring.radius; } else alpha = markAlpha(age, marks.life[i]);
          }
          if (alpha <= 0) { mm.setMatrixAt(i, ZERO); continue; }
          mm.setMatrixAt(i, _m.makeScale(md.size, 1, md.size).setPosition(md.x, md.y, md.z));
          a[i * 4] = md.ring ? 1 : 0; a[i * 4 + 1] = alpha; a[i * 4 + 2] = radius; a[i * 4 + 3] = md.seed;
          t[i * 3] = md.color.r; t[i * 3 + 1] = md.color.g; t[i * 3 + 2] = md.color.b;
        }
        mm.instanceMatrix.needsUpdate = true;
        attrs.mark.needsUpdate = true;
        attrs.tint.needsUpdate = true;
      }
    }
    if (dm) {
      const live = poolLive(debris, now);
      dm.visible = live > 0;
      if (live > 0) {
        for (let i = 0; i < DEBRIS_CAP; i++) {
          const dd = debrisData[i];
          const age = now - debris.born[i];
          if (!dd.d || age >= debris.life[i]) { dm.setMatrixAt(i, ZERO); continue; }
          debrisPose(dd.d, dd.x, dd.y, dd.z, dd.floorY, age / 1000, debris.life[i] / 1000, _pose);
          _q.setFromEuler(_e.set(_pose.rx, _pose.ry, 0));
          dm.setMatrixAt(i, _m.compose(_p.set(_pose.x, _pose.y, _pose.z), _q, _s.setScalar(_pose.scale)));
          dm.setColorAt(i, dd.color);
        }
        dm.instanceMatrix.needsUpdate = true;
        if (dm.instanceColor) dm.instanceColor.needsUpdate = true;
      }
    }
  });

  return (
    <group>
      <instancedMesh ref={markRef} args={[markGeo, markMat, MARK_CAP]} frustumCulled={false} renderOrder={1} />
      <instancedMesh ref={debrisRef} args={[debrisGeo, debrisMat, DEBRIS_CAP]} frustumCulled={false} castShadow={false} />
    </group>
  );
}
