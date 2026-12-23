// LightMotes — fireflies: slow additive billboards drifting in a box around the camera, present only where the colour
// script says the hour has them (render/motePresence.ts: at night, a share at dusk and before dawn, none by day, none
// under the boss), and faded out near the camera so none sits on the lens. ONE instanced plane mesh with GPU
// billboarding in the vertex shader; per-instance React meshes would thrash the reconciler at 100+ instances.
//
// The per-instance seed/phase/speed come from a SEEDED stream (makeSeededRandom), so the cloud
// layout is identical across runs.
//
// PERF: count is tier-gated (low << med << high). Each mote is a tiny additive quad with
// depthWrite off — fill-rate is the only cost, and by day the mesh is not drawn at all. The
// vertex shader does the motion + billboarding on the GPU, so the CPU cost is one buffer
// set-up on mount and a few uniform writes per frame.
import React, { useRef, useMemo, useLayoutEffect, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { makeSeededRandom } from '../game/seededRandom.ts';
import { skyFrameRef } from './mood.ts';
import { EMBER_MOTE, FIREFLY_COLOR, FIREFLY_OPACITY, MOTE_MIN_PRESENCE, motePresence } from './motePresence.ts';
import { MOTE_BOX, makeMoteMaterial } from './moteMaterial.ts';

// Mote count is supplied by the caller from the active quality tier (`TIERS[tier].moteCount`
// in quality.ts): low 36 / med 80 / high 140. Fill-rate scales with count, so low-end
// devices get a sparse layer and high-end gets the full signature cloud.
const DEFAULT_COUNT = 140;

// The motes occupy a box centred on the camera (render/moteMaterial.ts MOTE_BOX, half-extents in metres).
// Motion is a slow upward drift + a small lateral sway, wrapped within the box so the cloud
// is steady-state (no spawn/despawn pops). The box follows the camera each frame.
const BOX = MOTE_BOX;

// Drift speeds (m/s and rad/s) — deliberately SLOW so motes read as ambient dust, not snow.
const RISE_MIN = 0.18, RISE_SPAN = 0.42;     // vertical rise speed range
const SWAY_FREQ_MIN = 0.10, SWAY_FREQ_SPAN = 0.35; // lateral sway frequency range

const FIREFLY = new THREE.Color(FIREFLY_COLOR);
const EMBER = new THREE.Color(EMBER_MOTE.color).multiplyScalar(EMBER_MOTE.gain);

export function LightMotes({ count = DEFAULT_COUNT }) {
  const camera = useThree((s) => s.camera);
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const clockRef = useRef(new THREE.Clock());

  // Seeded per-instance attributes (positions + drift phases).
  const [seeds, phases] = useMemo(() => {
    const rnd = makeSeededRandom('light-motes-layout');
    const s = new Float32Array(count * 3);
    const p = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      s[i * 3 + 0] = (rnd() - 0.5) * 2 * BOX.w;
      s[i * 3 + 1] = (rnd() - 0.5) * 2 * BOX.h;
      s[i * 3 + 2] = (rnd() - 0.5) * 2 * BOX.d;
      p[i * 4 + 0] = RISE_MIN + rnd() * RISE_SPAN;          // rise speed
      p[i * 4 + 1] = SWAY_FREQ_MIN + rnd() * SWAY_FREQ_SPAN; // sway freq
      p[i * 4 + 2] = rnd() * Math.PI * 2;                    // sway phase
      p[i * 4 + 3] = rnd();                                  // twinkle seed
    }
    return [s, p];
  }, [count]);

  // The classic ShaderMaterial, or its node twin under the WebGPU renderer (render/moteMaterial.ts); either keeps its
  // uniforms as `material.uniforms` under the same names, so the frame loop below writes both alike.
  const material = useMemo(() => makeMoteMaterial(), []);
  useEffect(() => () => material.dispose(), [material]);
  const { uniforms } = material;
  const fireflySize = useMemo(() => uniforms.uScale.value, [uniforms]);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const geom = mesh.geometry;
    geom.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));
    geom.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 4));
  }, [seeds, phases]);

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const presence = motePresence(skyFrameRef.current);
    mesh.visible = presence >= MOTE_MIN_PRESENCE;
    const { blood } = skyFrameRef.current;
    uniforms.uColor.value.copy(FIREFLY).lerp(EMBER, blood);
    uniforms.uScale.value = fireflySize * (1 + (EMBER_MOTE.scale - 1) * blood);
    uniforms.uOpacity.value = FIREFLY_OPACITY * presence;
    uniforms.uTime.value = clockRef.current.getElapsedTime(); // slow continuous drift
    uniforms.uOrigin.value.copy(camera.position);
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]} matrixAutoUpdate={false} frustumCulled={false} renderOrder={2}>
      <planeGeometry args={[0.5, 0.5]} />
      <primitive object={material} attach="material" />
    </instancedMesh>
  );
}
