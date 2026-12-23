// LookoutView.tsx: the Ember Kite on the watchtower (lookout.ts), for a player who has not taken theirs: spread
// under the tower's roof, facing the way it wants to go, a warm breath of light under the shingles that is seen from the Hearth, and sparks climbing the ladder's side.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GameMethods } from '../GameMethods.ts';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { WATCHTOWER } from '../world/hubLayout.ts';
import { getToonGradient } from '../render/characterStyle.js';
import { wingGeometry, rippleWing } from './wingGeometry.js';

const WARM = new THREE.Color('#FFB04A');
const SEEN_M = 70; // past this only the glow is worth drawing
const GLOW_M = 3.4;
const TAKE_S = 0.55;
const MID = [0, -0.75, 1.3] as const; // brings the wing's middle to where it hangs
const _w = new THREE.Vector3();

/** A soft round of light, brightest in its middle and gone at its rim. */
function halo() {
  const g = new THREE.CircleGeometry(GLOW_M, 28);
  const p = g.getAttribute('position');
  const colors = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) colors.set([WARM.r, WARM.g, WARM.b, i === 0 ? 1 : 0], i * 4);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  return g;
}

/** `taken`: it is the player's now; it folds into them and is gone. */
export default function Lookout({ taken }: { taken: boolean }) {
  const kite = useRef<THREE.Group>(null), beam = useRef<THREE.Mesh>(null);
  const left = useRef(1), due = useRef(0);
  const wing = useMemo(wingGeometry, []);
  const light = useMemo(halo, []);
  const mats = useMemo(() => {
    const glow = (o: THREE.MeshBasicMaterialParameters) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending, ...o });
    return {
      cloth: new THREE.MeshToonMaterial({ vertexColors: true, side: THREE.DoubleSide, gradientMap: getToonGradient(), emissive: '#3A1E08' }),
      beam: glow({ vertexColors: true, side: THREE.DoubleSide, }),
    };
  }, []);
  useEffect(() => () => { wing.dispose(); light.dispose(); for (const m of Object.values(mats)) m.dispose(); }, [wing, light, mats]);

  useFrame((state, delta) => {
    const g = kite.current;
    if (!g || !g.parent || !beam.current) return;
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
    mats.beam.opacity = (0.34 + 0.05 * Math.sin(time * 2.2)) * k;
    beam.current.quaternion.copy(state.camera.quaternion);
    const near = k > 0 && Math.hypot(state.camera.position.x - WATCHTOWER.x, state.camera.position.z - WATCHTOWER.z) < SEEN_M;
    g.visible = near;
    if (!near) return;
    rippleWing(wing, time, 0.8);
    // Sparks climb from the ladder's foot.
    if ((due.current += worldDelta(delta) * 5) < 1) return;
    due.current %= 1;
    const R = Math.random;
    GameMethods.scatter?.glint(WATCHTOWER.x + (R() - 0.5) * 1.5, WATCHTOWER.y + 0.3 + R() * 1.5, WATCHTOWER.z - 1.9 - R() * 0.7, WARM, 0.035 + R() * 0.03, 3.5 + R() * 3, 0.8 + R() * 0.5);
  });

  return (
    <group name="lookout-kite" position={[WATCHTOWER.x, WATCHTOWER.y, WATCHTOWER.z]}>
      <group ref={kite}><mesh geometry={wing} material={mats.cloth} position={MID} castShadow /></group>
      <mesh ref={beam} geometry={light} material={mats.beam} position={[0, WATCHTOWER.floor + 1.9, 0]} />
    </group>
  );
}
