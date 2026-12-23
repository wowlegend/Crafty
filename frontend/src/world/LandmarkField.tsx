// LandmarkField.jsx — draws every landmark in sight (world/landmarkField.js): the shrines and sky-arches, the Blight
// Heart's monolith over the lair, and the column of light over each relit shrine.
//
// TWO meshes for all of them, rebuilt only when the player crosses a REBUILD_M cell or the relit set changes, never on
// a frame that changes neither: the stone (the toon material the characters wear, lit and shadowed, with no ink line:
// a landmark is built ground, like the land and the trees) and the lights (unlit, colour times intensity, past 1 so the
// bloom takes them). A landmark fading at the edge of its reach is dithered out by alphaHash, which TAA smooths; it is
// never blended, so the stone still writes depth and sorts like any solid.
// Game-Loop-Isolation: the player position and the relit list are transient reads in useFrame; the relit beams are
// React, subscribed to the relit list alone, and never touched by the loop.
import { useMemo, useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore.jsx';
import { isCaptureMode } from '../devtest/captureMode.ts';
import { getClimateSeed } from './climate.ts';
import { MobToonMaterial } from '../render/MobToonMaterial.jsx';
import { landmarksInSight, fillLandmarkBoxes, boxIndex, BOX_VERTS, type BoxBuffers } from './landmarkField.ts';
import type { Rgb } from './biomeTable.ts';
import { landmarkAt } from './shrines.ts';
import { landmarkTop, LIT_EMBER } from './landmarkShapes.ts';

// About 45 landmarks are in sight at once (seed 12345), at most 14 stone boxes and one light each.
const BODY_BOXES = 1536;
const GLOW_BOXES = 192;
const REBUILD_M = 8;
const LIT_BEAM_M = 160;

function boxGeometry(boxes: number) {
  const g = new THREE.BufferGeometry<Record<'position' | 'normal' | 'color', THREE.BufferAttribute>>();
  const n = boxes * BOX_VERTS;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
  g.setIndex(new THREE.BufferAttribute(boxIndex(boxes), 1));
  g.setDrawRange(0, 0);
  return g;
}

type Boxes = ReturnType<typeof boxGeometry>;

const buffersOf = (g: Boxes) => ({
  positions: g.getAttribute('position').array,
  normals: g.getAttribute('normal').array,
  colors: g.getAttribute('color').array,
}) as BoxBuffers;

function publish(g: Boxes, boxes: number) {
  for (const name of ['position', 'normal', 'color'] as const) {
    const a = g.getAttribute(name);
    a.clearUpdateRanges();
    a.addUpdateRange(0, boxes * BOX_VERTS * a.itemSize);
    a.needsUpdate = true;
  }
  g.setDrawRange(0, boxes * 36);
}

const linear = new Map<string, Rgb>();
function toLinear(hex: string) {
  let c = linear.get(hex);
  if (!c) { const k = new THREE.Color(hex); c = [k.r, k.g, k.b]; linear.set(hex, c); }
  return c;
}

export function LandmarkField() {
  const body = useMemo(() => boxGeometry(BODY_BOXES), []);
  const glow = useMemo(() => boxGeometry(GLOW_BOXES), []);
  const built = useRef<{ key: string; lit: readonly string[] } | null>(null);
  const beamGroup = useRef<THREE.Group>(null);
  const litShrines = useGameStore((st) => st.litShrines);
  const beams = useMemo(() => (litShrines || []).map((key) => {
    const m = /^(-?\d+)_(-?\d+)$/.exec(key);
    const site = m ? landmarkAt(Number(m[1]), Number(m[2])) : null;
    return site && site.type === 0 ? { key, x: site.worldX, z: site.worldZ, y: landmarkTop(site.surfaceY) + 4 + LIT_BEAM_M / 2 } : null;
  }).filter((b) => b !== null), [litShrines]);
  useEffect(() => () => { body.dispose(); glow.dispose(); }, [body, glow]);

  useFrame(() => {
    const s = useGameStore.getState();
    const p = s.playerPosition;
    if (!p) return;
    const lit = s.litShrines || [];
    // The one place the capture flag decides: capture frames leave out the real-play lights (the crystals, the lair's
    // glow and the relit beams), so the frames judge the stone; a switch into capture after boot rebuilds the field.
    const mode = isCaptureMode() ? 'capture' : 'play';
    if (beamGroup.current) beamGroup.current.visible = mode === 'play';
    const key = `${Math.floor(p.x / REBUILD_M)},${Math.floor(p.z / REBUILD_M)},${mode},${getClimateSeed()}`;
    if (built.current && built.current.key === key && built.current.lit === lit) return;
    const counts = fillLandmarkBoxes(landmarksInSight(p.x, p.z, lit), buffersOf(body), buffersOf(glow), toLinear, mode === 'capture');
    publish(body, counts.body);
    publish(glow, counts.glow);
    built.current = { key, lit };
  });

  return (
    <group name="landmark-field" matrixAutoUpdate={false}>
      <mesh geometry={body} matrixAutoUpdate={false} frustumCulled={false} castShadow={false} receiveShadow>
        <MobToonMaterial color="#ffffff" vertexColors alphaHash moonlit />
      </mesh>
      <mesh geometry={glow} matrixAutoUpdate={false} frustumCulled={false} castShadow={false}>
        <meshBasicMaterial vertexColors alphaHash toneMapped={false} />
      </mesh>
      {/* A relit shrine's column of light, unfogged and additive like FarBeacon's guiding beam, seen across the frontier. */}
      <group ref={beamGroup}>
        {beams.map((b) => (
          <mesh key={b.key} position={[b.x, b.y, b.z]}>
            <cylinderGeometry args={[1.6, 2.4, LIT_BEAM_M, 12, 1, true]} />
            <meshBasicMaterial color={LIT_EMBER} transparent opacity={0.22} depthWrite={false} toneMapped={false}
              fog={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} />
          </mesh>
        ))}
      </group>
    </group>
  );
}
