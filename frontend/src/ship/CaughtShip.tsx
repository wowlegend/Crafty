// The ship in the face of the wave that never fell (caught.ts): she was climbing it when it froze, her keel in the ice, her bow to the crest and her sails full of a
// wind that has gone. Her model comes when somebody is near enough to see her; she is posed once, and then as still as the rest, until somebody melts her free: then she
// flies, full of light, and sheds it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { farWaits } from '../render/farWaits.ts';
import { PooledLight } from '../render/lightPool.tsx';
import { useGameStore } from '../store/useGameStore.tsx';
import { onWaveAt, STRUCK } from '../world/standingWave.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { waveHere } from '../world/standingWaveHere.ts';
import { berthIn, caught, LARGE, lasts, onWay, SHUDDERS_S, wasAt } from './caught.ts';
import { preloadShip } from './ShipBody.tsx';
import { makeShip } from './shipModel.ts';

/** From how far off she is seen, metres. */
const SEEN = 620;
const SAILING = { set: 1, fill: 0.95, side: 0.5, wheel: 0.4, rudder: 0.3, gunYaw: 0, gunPitch: 0, recoil: 0, night: 0.9, sky: 0 };
/** Before she is lost in the light she came to, seconds. */
const FADES_S = 2.4;
const FIRES = 3;

/** Before the gold in its broken face. */
const glow = (() => { const [x, y, z] = onWaveAt(STRUCK.a, STRUCK.v); return [x, y, z + 7] as [number, number, number]; })();

/** The ice that comes off her: a few pieces at each fire, and all of it as she goes. What each does is known from when it broke. */
const PIECES = 120, AT_A_HIT = 34, FALL = 13, GONE_S = 5.2;
const piece = (() => { const g = new THREE.IcosahedronGeometry(1, 0), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) { const s = 1 + 0.35 * Math.sin(p.getX(i) * 9 + p.getY(i) * 5); p.setXYZ(i, p.getX(i) * 0.42 * s, p.getY(i) * s, p.getZ(i) * 0.3); } g.computeVertexNormals(); return g; })();
const rime = new THREE.MeshStandardMaterial({ color: '#c9f0ff', emissive: '#2f7fa8', emissiveIntensity: 0.5, roughness: 0.18, metalness: 0, flatShading: true });
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _r = new THREE.Quaternion(), _a = new THREE.Vector3();
const some = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
function breaks(mesh: THREE.InstancedMesh, lies: ReturnType<typeof berthIn>, since: number, whole: boolean) {
  const n = whole ? PIECES : AT_A_HIT, size = whole ? 1 : 0.6, forth = whole ? 1 : 0.55;
  for (let i = 0; i < n; i++) {
    const t = Math.max(0, since - some(i, 1) * (whole ? 0.9 : 0.12));
    _p.set((some(i, 2) - 0.5) * 9, some(i, 3) * 1.5 - 1, (some(i, 4) - 0.5) * 30).applyQuaternion(lies.turn).add(lies.at);
    _v.set((some(i, 5) - 0.5) * 12, 3 + some(i, 6) * 9, (some(i, 7) - 0.5) * 9).multiplyScalar(forth).applyQuaternion(lies.turn);
    _p.addScaledVector(_v, t); _p.y -= (FALL * t * t) / 2;
    _r.setFromAxisAngle(_a.set(some(i, 8) - 0.5, some(i, 9) - 0.5, some(i, 10) - 0.5).normalize(), t * (2 + some(i, 11) * 6) + i);
    const left = t <= 0 ? 0 : Math.min(1, t * 9) * Math.min(1, Math.max(0, (_p.y - SEA_LEVEL - 1.5) / 3)) * Math.min(1, GONE_S - since);
    mesh.setMatrixAt(i, _m.compose(_p, _r, _s.setScalar(Math.max(0.0001, left * size * (0.5 + 2.1 * some(i, 12) ** 3)))));
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
}

/** The light she leaves behind her: a band of it where her keel was, that widens and goes out. */
const ROWS = 56, STEP_S = 0.085;
function band() {
  const g = new THREE.BufferGeometry(), index: number[] = [];
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ROWS * 9), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(ROWS * 12).map((_, i) => [1.7, 1.15, 0.5, 0][i % 4]!), 4));
  for (let r = 0; r < ROWS - 1; r++) for (const c of [0, 1]) { const a = r * 3 + c; index.push(a, a + 3, a + 1, a + 3, a + 4, a + 1); }
  g.setIndex(index);
  return g;
}
const silk = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
function trails(g: THREE.BufferGeometry, f: NonNullable<typeof caught.flight>, t: number, left: number) {
  const at = g.getAttribute('position') as THREE.BufferAttribute, lit = g.getAttribute('color') as THREE.BufferAttribute;
  for (let r = 0; r < ROWS; r++) {
    const s = t - 0.35 - r * STEP_S, k = r / (ROWS - 1);
    wasAt(f, s, _p); wasAt(f, s - 0.1, _v).sub(_p);
    const l = Math.hypot(_v.x, _v.z) || 1, wide = 1.1 + 2.6 * k, wave = Math.sin(s * 5.2) * 0.9 * k, on = s > SHUDDERS_S + 0.8 ? left * (1 - k) ** 1.5 * Math.min(1, r / 3) * (0.8 + 0.2 * Math.sin(s * 11)) : 0;
    for (const c of [-1, 0, 1]) { at.setXYZ(r * 3 + c + 1, _p.x - (_v.z / l) * wide * c, _p.y - 1.4 + wave * (c === 0 ? 1 : 0.6), _p.z + (_v.x / l) * wide * c); lit.setW(r * 3 + c + 1, c === 0 ? 0.85 * on : 0); }
  }
  at.needsUpdate = lit.needsUpdate = true;
}

export function CaughtShip() {
  const wave = useRef<THREE.Group>(null), ice = useRef<THREE.InstancedMesh>(null), light = useRef<THREE.Mesh>(null), trail = useMemo(band, []), her = useRef<THREE.Group>(null), deck = useRef<THREE.Object3D & { intensity: number }>(null), keel = useRef<THREE.Object3D & { intensity: number }>(null);
  const [asked, setAsked] = useState(false), [ship, setShip] = useState<ReturnType<typeof makeShip> | null>(null), look = useMemo(() => ({ ...SAILING }), []), shed = useRef(0);
  useEffect(() => () => trail.dispose(), [trail]);
  useEffect(() => {
    if (!asked) return;
    let gone = false, made: ReturnType<typeof makeShip> | null = null;
    preloadShip().then((a) => { if (gone) return; made = makeShip(a); made.pose(look, 7.3); setShip(made); }).catch((err) => console.warn('the ship in the wave did not load', err));
    return () => { gone = true; made?.dispose(); };
  }, [asked, look]);
  useFrame(({ camera }, delta) => {
    const g = wave.current, s = her.current, w = waveHere(), f = caught.flight, near = w !== null && Math.hypot(camera.position.x - w.x, camera.position.z - w.z) < SEEN;
    if (!g || !s) return;
    g.visible = near;
    if (light.current) light.current.visible = f !== null || (near && !caught.gone); // all of it in one point till then, and its shader is there when she goes
    s.visible = f !== null || (near && !caught.gone);
    const broke = worldNow() / 1000 - (f ? f.since + SHUDDERS_S : caught.struckAt), falls = ice.current;
    // One unseen piece stands by from the moment she is near, so that the first fire waits for no shader.
    if (falls) { falls.visible = near; if (near && broke >= 0 && broke < GONE_S) breaks(falls, berthIn(w), broke, f !== null); else if (falls.count !== 1) { falls.setMatrixAt(0, _m.makeScale(0.0001, 0.0001, 0.0001)); falls.count = 1; falls.instanceMatrix.needsUpdate = true; } }
    if (!w || !(near || f)) return;
    g.position.set(w.x, SEA_LEVEL, w.z); g.rotation.y = Math.atan2(w.fx, w.fz);
    if (!asked && !(caught.gone && !f) && !farWaits()) setAsked(true);
    if (caught.gone && !f) { for (const l of [deck.current, keel.current]) if (l) l.intensity = 0; return; }
    const now = worldNow() / 1000, dt = worldDelta(delta) as number, warm = Math.min(1, caught.melt / FIRES);
    if (!f) {
      const lies = berthIn(w), since = now - caught.struckAt;
      s.position.copy(lies.at); s.quaternion.copy(lies.turn); s.scale.setScalar(LARGE);
      if (since < 0.9) s.position.y += Math.sin(since * 50) * 0.16 * (0.9 - since);
      if (deck.current) deck.current.intensity = 16 + 30 * warm;
      if (keel.current) keel.current.intensity = 34 * warm;
      if (ship && Math.abs(look.sky - warm * 0.5) > 0.01) { look.sky += (warm * 0.5 - look.sky) * Math.min(1, dt * 2); ship.pose(look, 7.3); }
      return;
    }
    const t = now - f.since, lies = onWay(f, t, dt), left = Math.min(1, Math.max(0, (lasts(f) - t) / FADES_S));
    s.position.copy(lies.at); s.quaternion.copy(lies.turn); s.scale.setScalar(LARGE * (0.02 + 0.98 * left));
    Object.assign(look, { sky: Math.min(1, t / 1.4) * (1.5 + 2.5 * (1 - left)), fill: 1, side: Math.max(-1, Math.min(1, 0.5 - f.roll * 2)) });
    ship?.pose(look, now);
    trails(trail, f, t, left);
    if (deck.current) deck.current.intensity = 46 * left;
    if (keel.current) keel.current.intensity = 90 * left;
    shed.current += dt;
    if (shed.current > 0.07) { shed.current = 0; useGameStore.getState().triggerGPUSparks?.({ x: lies.at.x, y: lies.at.y - 1.6, z: lies.at.z }, '#FFD27A', 7); }
  });
  return (
    <>
      {ship && <instancedMesh ref={ice} args={[piece, rime, PIECES]} name="wave-ice-falls" frustumCulled={false} visible={false} castShadow={false} />}
      <mesh ref={light} geometry={trail} material={silk} name="caught-ship-trail" frustumCulled={false} visible={false} />
      <group ref={wave} name="wave-gold" visible={false}>{ship && <PooledLight position={glow} color="#ffb23e" intensity={42} distance={52} decay={1.5} />}</group>
      <group ref={her} name="caught-ship" visible={false}>
        {ship && <primitive object={ship.group} />}
        {ship && <PooledLight ref={deck} position={[0, 7.5, 11]} color="#ffb258" intensity={16} distance={26} decay={1.7} />}
        {ship && <PooledLight ref={keel} position={[0, -2.4, 0]} color="#ffc868" intensity={0} distance={60} decay={1.4} />}
      </group>
    </>
  );
}
