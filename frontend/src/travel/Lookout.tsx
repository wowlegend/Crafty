// Lookout.tsx: the Ember Kite on the watchtower (lookout.js), for a player who has not taken theirs: spread
// under the tower's roof, facing the way it wants to go, a shaft of light over it that is seen from the Hearth, and sparks climbing the ladder's side.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { WATCHTOWER } from '../world/hubLayout.js';
import { getToonGradient } from '../render/characterStyle.js';
import { wingGeometry, rippleWing } from './wingGeometry.js';

const WARM = new THREE.Color('#FFB04A');
const SEEN_M = 70; // past this only the shaft of light is worth drawing
const BEAM_M = 46;
const SPARKS = 22;
const TAKE_S = 0.55;
const MID = [0, -0.75, 1.3] as const; // brings the wing's middle to where it hangs
const hash = (i: number, k: number) => { const x = Math.sin(i * 91.7 + k * 217.3) * 43758.5453; return x - Math.floor(x); };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _w = new THREE.Vector3();

/** A shaft that is brightest at its foot and gone at its top. */
function shaft() {
  const g = new THREE.CylinderGeometry(0.5, 0.75, BEAM_M, 16, 8, true).translate(0, BEAM_M / 2, 0);
  const p = g.getAttribute('position');
  const colors = new Float32Array(p.count * 4);
  _c.copy(WARM);
  for (let i = 0; i < p.count; i++) {
    const k = Math.pow(1 - p.getY(i) / BEAM_M, 1.6);
    colors.set([_c.r, _c.g, _c.b, k], i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  return g;
}

/** `taken`: it is the player's now; it folds into them and is gone. */
export default function Lookout({ taken }: { taken: boolean }) {
  const kite = useRef<THREE.Group>(null), beam = useRef<THREE.Mesh>(null), sparks = useRef<THREE.InstancedMesh>(null);
  const left = useRef(1);
  const wing = useMemo(wingGeometry, []);
  const light = useMemo(shaft, []);
  const mats = useMemo(() => {
    const glow = (o: THREE.MeshBasicMaterialParameters) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending, ...o });
    return {
      cloth: new THREE.MeshToonMaterial({ vertexColors: true, side: THREE.DoubleSide, gradientMap: getToonGradient(), emissive: '#3A1E08' }),
      beam: glow({ vertexColors: true, side: THREE.DoubleSide, blending: THREE.NormalBlending }),
      spark: glow({}),
    };
  }, []);
  useEffect(() => () => { wing.dispose(); light.dispose(); for (const m of Object.values(mats)) m.dispose(); }, [wing, light, mats]);

  useFrame((state, delta) => {
    const g = kite.current, mesh = sparks.current;
    if (!g || !g.parent || !beam.current || !mesh) return;
    const time = worldNow() / 1000;
    if (taken) left.current = Math.max(0, left.current - worldDelta(delta) / TAKE_S);
    const k = left.current * left.current * (3 - 2 * left.current);
    g.position.set(0, WATCHTOWER.floor + 1.95 + Math.sin(time * 1.3) * 0.08, 0);
    if (taken) {
      _w.copy(state.camera.position);
      g.parent.worldToLocal(_w);
      _w.y -= 0.5;
      g.position.lerp(_w, 1 - k);
    }
    g.rotation.y = Math.PI / 2 + Math.sin(time * 0.6) * 0.12 + (1 - k) * 4; // it faces out along the board
    g.rotation.z = Math.sin(time * 0.9) * 0.08;
    g.scale.setScalar(Math.max(0.001, 0.6 * k));
    beam.current.visible = k > 0;
    mats.beam.opacity = (0.5 + 0.08 * Math.sin(time * 2.2)) * k;
    const near = k > 0 && Math.hypot(state.camera.position.x - WATCHTOWER.x, state.camera.position.z - WATCHTOWER.z) < SEEN_M;
    g.visible = mesh.visible = near;
    if (!near) return;
    rippleWing(wing, time, 0.8);
    for (let i = 0; i < SPARKS; i++) {
      const up = (hash(i, 1) + time * (0.1 + 0.08 * hash(i, 2))) % 1;
      _p.set((hash(i, 3) - 0.5) * 1.5 + Math.sin(time * 1.7 + i) * 0.1, 0.3 + up * 7.2, -1.9 - hash(i, 4) * 0.7);
      _s.setScalar(0.045 + 0.05 * hash(i, 5));
      mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
      mesh.setColorAt(i, _c.copy(WARM).multiplyScalar(1.7 * k * Math.sin(Math.PI * up)));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <group name="lookout-kite" position={[WATCHTOWER.x, WATCHTOWER.y, WATCHTOWER.z]}>
      <group ref={kite}><mesh geometry={wing} material={mats.cloth} position={MID} castShadow /></group>
      <mesh ref={beam} geometry={light} material={mats.beam} position={[0, WATCHTOWER.floor + 4.2, 0]} />
      <instancedMesh ref={sparks} args={[undefined, mats.spark, SPARKS]} frustumCulled={false}><octahedronGeometry args={[1]} /></instancedMesh>
    </group>
  );
}
