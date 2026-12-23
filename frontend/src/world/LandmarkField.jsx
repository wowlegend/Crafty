// LandmarkField.jsx: every landmark in sight (world/landmarkField.js), and the column of light over each relit shrine.
// The models, their material and three's GLTFLoader are one lazy chunk (render/LandmarkModels.jsx): the horizon is bare
// for the second or two it takes, and stays so if it fails.
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { landmarkAt } from './shrines.js';
import { landmarkStanding } from './landmarkField.js';
import { LANDMARK_DESIGNS } from './landmarkDesigns.js';

const LIT_EMBER = '#FFB347';
const LIT_BEAM_M = 160;
const LandmarkModels = React.lazy(() => import('../render/LandmarkModels.jsx').catch((err) => {
  console.warn('[landmarks] the models did not load', err);
  return { default: () => null };
}));

export function LandmarkField() {
  const litShrines = useGameStore((st) => st.litShrines);
  const beams = useMemo(() => (litShrines || []).map((key) => {
    const m = /^(-?\d+)_(-?\d+)$/.exec(key);
    const site = m ? landmarkAt(Number(m[1]), Number(m[2])) : null;
    if (!site || site.type !== 0) return null;
    const { kind, y } = landmarkStanding(site);
    return { key, x: site.worldX, z: site.worldZ, y: y + (LANDMARK_DESIGNS[kind].light ?? 10) + LIT_BEAM_M / 2 };
  }).filter(Boolean), [litShrines]);
  return (
    <group name="landmark-field">
      <React.Suspense fallback={null}><LandmarkModels /></React.Suspense>
      {/* A relit shrine's column of light, unfogged and additive like FarBeacon's guiding beam, seen across the frontier. */}
      {beams.map((b) => (
        <mesh key={b.key} position={[b.x, b.y, b.z]}>
          <cylinderGeometry args={[1.6, 2.4, LIT_BEAM_M, 12, 1, true]} />
          <meshBasicMaterial color={LIT_EMBER} transparent opacity={0.22} depthWrite={false} toneMapped={false}
            fog={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} />
        </mesh>
      ))}
    </group>
  );
}
