import { useMemo, useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore.jsx';
import { isCaptureMode } from '../devtest/captureMode.ts';
import { getLiveZones } from './ElementZoneSystem.tsx';
import { makeWarmUp } from '../render/warmUp.js';
import type { Point } from '../types/place.ts';

const ZONE_POOL = 24; // the design's decal cap (rings + their ink skirts share it)
const CHAR_POOL = 16; // scorch ring-buffer (oldest-overwritten)

const FIRE = '#FF7A3C';
const CHAR_INK = '#141414';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

/** Where a zone stands, or the scorch it left: its middle and its radius. */
interface Mark extends Point { r: number }

/**
 * ElementZoneRenderSystem — S2-B4-M6: zones become VISIBLE. Two always-mounted instanced
 * pools at the SCENE ROOT (the GPUSparkSystem precedent — NOT under the player's body:
 * a transformed parent would carry world-positioned rings along with it; and NOT a rotated
 * parent group: instance matrices compose in mesh-local space, so a -90° parent swizzles
 * world positions — the flat orientation is baked into the GEOMETRY instead).
 * THE CAPTURE STANCE (plan + review-verified): the LOGIC is gated (the bridge keeps the
 * live registry empty in every normal capture) — this renderer stays UN-gated so the
 * showcase card can inject zones and draw them; the breathing pulse freezes via now=0.
 * Char: a zone that vanishes leaves a scorch; a 2-frame grace after the dawn flip absorbs the bridge-order race
 * (the renderer mounts earlier in the tree and would otherwise see zones vanish AFTER
 * consuming the isDay edge — the review's one-frame-race finding).
 */
export function ElementZoneRenderSystem() {
  const ringRef = useRef<THREE.InstancedMesh>(null);
  const skirtRef = useRef<THREE.InstancedMesh>(null);
  const charRef = useRef<THREE.InstancedMesh>(null);
  const prevZonesRef = useRef(new Map<number, Mark>()); // by id, as drawn last frame
  const charsRef = useRef<Mark[]>([]);    // the scorch ring-buffer
  const charWriteRef = useRef(0);
  const prevIsDayRef = useRef(true);
  const dawnGraceRef = useRef(0);
  const warming = useMemo(() => makeWarmUp(), []);

  // flat-on-ground baked ONCE into the geometries (rings/discs are XY-plane natives)
  const ringGeo = useMemo(() => {
    const g = new THREE.RingGeometry(0.72, 1, 32);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const charGeo = useMemo(() => {
    const g = new THREE.CircleGeometry(0.9, 24);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const skirtGeo = useMemo(() => {
    const g = new THREE.CircleGeometry(1.05, 32);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);

  // baked-once geometries are prop-attached -> dispose on unmount
  useEffect(() => () => { ringGeo.dispose(); charGeo.dispose(); skirtGeo.dispose(); }, [ringGeo, charGeo, skirtGeo]);

  useFrame((state) => {
    const ring = ringRef.current;
    const skirt = skirtRef.current;
    const char = charRef.current;
    if (!ring || !char || !skirt) return;

    const store = useGameStore.getState(); // transient read (Game-Loop-Isolation)
    const zones = getLiveZones().zones;
    const now = isCaptureMode() ? 0 : state.clock.elapsedTime;

    // dawn: scorch doesn't outlive the night; the 2-frame grace absorbs the
    // renderer-before-bridge order on the flip frame (see the header note).
    if (store.isDay && !prevIsDayRef.current) {
      charsRef.current = [];
      charWriteRef.current = 0;
      dawnGraceRef.current = 2;
    }
    prevIsDayRef.current = store.isDay;

    // the char diff: zones that vanished since last frame leave a scorch
    if (dawnGraceRef.current > 0) {
      dawnGraceRef.current -= 1;
    } else {
      for (const [id, z] of prevZonesRef.current) {
        let alive = false;
        for (const q of zones) if (q.id === id) { alive = true; break; }
        if (!alive) {
          if (charsRef.current.length < CHAR_POOL) charsRef.current.push({ x: z.x, y: z.y, z: z.z, r: z.r });
          else { charsRef.current[charWriteRef.current % CHAR_POOL] = { x: z.x, y: z.y, z: z.z, r: z.r }; }
          charWriteRef.current += 1;
        }
      }
    }
    prevZonesRef.current.clear();
    const warm = warming();
    for (const z of zones) prevZonesRef.current.set(z.id, { x: z.pos.x, y: z.pos.y, z: z.pos.z, r: z.radius });

    // the zone rings: a gentle breath, frozen at now=0 under capture.
    const n = Math.min(zones.length, ZONE_POOL);
    _q.identity();
    for (let i = 0; i < n; i++) {
      const z = zones[i];
      const sc = z.radius * (1 + 0.06 * Math.sin(now * 2.2 + z.id));
      _p.set(z.pos.x, z.pos.y + 0.06, z.pos.z);
      _s.set(sc, 1, sc);
      _m.compose(_p, _q, _s);
      ring.setMatrixAt(i, _m);
      // the INK SKIRT: a dark disc under the ring — the toon answer to additive wash-out
      // (additive color over a bright backdrop reads pastel; over ink it POPS).
      _p.set(z.pos.x, z.pos.y + 0.05, z.pos.z);
      _s.set(z.radius, 1, z.radius);
      _m.compose(_p, _q, _s);
      skirt.setMatrixAt(i, _m);
    }
    ring.count = n;
    skirt.count = n;
    ring.visible = skirt.visible = n > 0 || warm;
    if (n > 0) {
      ring.instanceMatrix.needsUpdate = true;
      skirt.instanceMatrix.needsUpdate = true;
    }

    // the scorch
    const chars = charsRef.current;
    const cn = Math.min(chars.length, CHAR_POOL);
    for (let i = 0; i < cn; i++) {
      const k = chars[i];
      _p.set(k.x, k.y + 0.04, k.z); // under the rings (+0.06) — no coplanar ambiguity
      _s.set(k.r, 1, k.r);
      _m.compose(_p, _q, _s);
      char.setMatrixAt(i, _m);
    }
    char.count = cn;
    char.visible = cn > 0 || warm;
    if (cn > 0) char.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      {/* char FIRST (normal blend under), rings after (additive on top) */}
      <instancedMesh ref={charRef} args={[charGeo, undefined, CHAR_POOL]} count={0} matrixAutoUpdate={false} frustumCulled={false}>
        <meshBasicMaterial color={CHAR_INK} transparent opacity={0.5} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={skirtRef} args={[skirtGeo, undefined, ZONE_POOL]} count={0} matrixAutoUpdate={false} frustumCulled={false}>
        <meshBasicMaterial color="#10131a" transparent opacity={0.42} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={ringRef} args={[ringGeo, undefined, ZONE_POOL]} count={0} matrixAutoUpdate={false} frustumCulled={false}>
        <meshBasicMaterial color={FIRE} toneMapped={false} transparent opacity={0.55}
          blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
      </instancedMesh>
    </group>
  );
}
