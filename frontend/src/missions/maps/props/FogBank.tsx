// FogBank.tsx: the fog that hides the treasure island: three rings of billows that drift past each other, and a skirt of mist on the water
// where they meet it. It wears the haze's own colour, so it is never a white wall at night.
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { worldDelta, worldNow } from '../../../game/worldClock.js';
import { fogPicture } from './pictures.ts';

/** Each ring: how far in from the bank's edge (a share of its radius), how tall and how thick, how fast it drifts, how often its picture goes round. */
const RINGS = [
  { at: 1, tall: 27, hide: 0.84, drift: 0.0016, round: 4, lift: 1.12 },
  { at: 0.9, tall: 35, hide: 0.93, drift: -0.0011, round: 3, lift: 1.07 },
  { at: 0.78, tall: 42, hide: 0.97, drift: 0.0007, round: 2, lift: 1.02 },
] as const;
/** Nearer than this to a ring it thins, so the eye goes through it and never sees an edge pass. */
const NEAR_M = 16;
const AROUND = 72, UP = 6;
const white = new THREE.Color(1, 1, 1), at = new THREE.Vector3();

/** A ring's wall, 1 m in radius and 1 tall, leaning out a little as it rises so its top is a brow and not a rim. */
function wall(round: number) {
  const n = AROUND, up = UP, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= up; j++) for (let i = 0; i <= n; i++) {
    const a = i / n * Math.PI * 2, v = j / up, r = 1 + 0.03 * Math.sin(v * Math.PI) - 0.05 * v * v + 0.018 * Math.sin(a * 7 + round) * v;
    pos.push(Math.sin(a) * r, v, Math.cos(a) * r); uv.push(i / n * round, v);
  }
  for (let j = 0; j < up; j++) for (let i = 0; i < n; i++) { const q = j * (n + 1) + i; idx.push(q, q + 1, q + n + 2, q, q + n + 2, q + n + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array((n + 1) * (up + 1) * 4).fill(1), 4).setUsage(THREE.DynamicDrawUsage));
  return g;
}
/** A wall turned edge-on to the eye would show its rim as a line: each upright of it thins as it turns away. `x`, `z`: the eye, in the ring's own radii. */
function turnAway(shape: THREE.BufferGeometry, x: number, z: number) {
  const c = shape.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i <= AROUND; i++) {
    const a = i / AROUND * Math.PI * 2, s = Math.sin(a), k = Math.cos(a), dx = x - s, dz = z - k, faces = Math.abs(dx * s + dz * k) / (Math.hypot(dx, dz) || 1), v = THREE.MathUtils.smoothstep(faces, 0.06, 0.62);
    for (let j = 0; j <= UP; j++) c.setW(j * (AROUND + 1) + i, v);
  }
  c.needsUpdate = true;
}
/** The mist lying on the water: thick under the walls, thinning out to open sea and in to the island. */
function skirt() {
  const n = 72, rows: readonly (readonly [number, number])[] = [[0.5, 0], [0.7, 0.75], [0.98, 0.9], [1.06, 0.62], [1.16, 0.2], [1.28, 0]], pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
  rows.forEach(([r, k], j) => { for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, q = r * (1 + 0.03 * Math.sin(a * 5 + j) + 0.02 * Math.sin(a * 11)); pos.push(Math.sin(a) * q, 0, Math.cos(a) * q); col.push(1, 1, 1, k); uv.push(i / n * 6, 0.3 + r * 0.12); } });
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < n; i++) { const q = j * (n + 1) + i; idx.push(q, q + n + 1, q + 1, q + 1, q + n + 1, q + n + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}

/** A bank of fog `r` metres in radius about its middle, standing on the water (its foot at y 0). `thick` 1 to 0 as it lifts. */
export function FogBank({ r, thick }: { r: number; thick: number }) {
  const root = useRef<THREE.Group>(null), k = useRef(thick);
  const made = useMemo(() => {
    const look = (more: THREE.MeshBasicMaterialParameters) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, ...more });
    return { walls: RINGS.map((q) => { const map = fogPicture().clone(); map.needsUpdate = true; return { shape: wall(q.round), look: look({ map, vertexColors: true }), map }; }), skirt: skirt(), mist: look({ vertexColors: true }) };
  }, []);
  React.useEffect(() => () => { for (const w of made.walls) { w.shape.dispose(); w.look.dispose(); w.map.dispose(); } made.skirt.dispose(); made.mist.dispose(); }, [made]);
  useFrame(({ camera, scene }, delta) => {
    const g = root.current;
    if (!g) return;
    k.current += (thick - k.current) * (1 - Math.exp(-(worldDelta(delta) as number) * 0.7));
    g.visible = k.current > 0.004;
    if (!g.visible) return;
    const t = worldNow() / 1000, haze = (scene.fog as THREE.FogExp2 | null)?.color ?? white;
    g.getWorldPosition(at);
    const off = Math.hypot(camera.position.x - at.x, camera.position.z - at.z), up = Math.max(0, camera.position.y - at.y);
    RINGS.forEach((q, i) => {
      const { look, map } = made.walls[i], tall = q.tall * (0.55 + 0.45 * k.current), gap = Math.abs(off - r * q.at), over = Math.min(1, Math.max(0, (up - tall * 0.7) / (tall * 0.5)));
      map.offset.x = t * q.drift * q.round;
      turnAway(made.walls[i].shape, (camera.position.x - at.x) / (r * q.at), (camera.position.z - at.z) / (r * q.at));
      // Lifting, it thins from the outside in and rises off the water.
      look.opacity = q.hide * Math.min(1, k.current * (1.5 - i * 0.2)) * Math.max(over, Math.min(1, 0.25 + 0.75 * gap / NEAR_M));
      look.color.copy(haze).multiplyScalar(q.lift);
      const m = g.children[i]; m.scale.set(r * q.at, tall, r * q.at); m.position.y = -1.2 + (1 - k.current) * 14;
    });
    made.mist.opacity = 0.8 * k.current; made.mist.color.copy(haze).multiplyScalar(1.03);
    g.children[RINGS.length].scale.set(r, 1, r);
  });
  return (
    <group ref={root}>
      {made.walls.map((w, i) => <mesh key={i} geometry={w.shape} material={w.look} frustumCulled={false} renderOrder={12 - i} dispose={null} />)}
      <mesh geometry={made.skirt} material={made.mist} position={[0, 1.3, 0]} frustumCulled={false} renderOrder={9} dispose={null} />
    </group>
  );
}
