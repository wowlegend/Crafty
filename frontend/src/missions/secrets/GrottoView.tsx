// GrottoView.tsx: the blue grotto that stands nearest (world/grottos.ts): the hollow rock, made off the page (grottoRock.ts), the day that falls through its crown, motes in
// it, the light of its pool, and the shell on its shore with the pearl in it. The water in it is the sea's own (render/waterMaterial.ts).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CuboidCollider, RigidBody, TrimeshCollider } from '@react-three/rapier';
import { PooledLight } from '../../render/lightPool.jsx';
import { fallingLight, grottoStone, type Pool } from '../../render/grottoStone.ts';
import { pearlShell, type Shine } from '../../render/pearlShell.ts';
import { surfacesHere } from '../../render/surface.ts';
import { water } from '../../render/waterNodes.ts';
import { worldDelta, worldNow } from '../../game/worldClock.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { SEA_LEVEL } from '../../world/oceanProfile.ts';
import { INNER, PEARL_AT, SKYLIGHT, WAY_IN, type Grotto } from '../../world/grottos.ts';
import { light, patch, roll } from '../glows.ts';
import { workOf } from '../halls/quarry.ts';
import type { Baked } from '../halls/bake.ts';
import type { Grottos } from './grotto.ts';
import type { grottoRock } from './grottoRock.ts';
import { once } from '../mend/Seal.tsx';

/** How near what is in it is drawn, metres. */
/** Its rock is solid from this near and stays so for longer: making it takes forty milliseconds, and one sails to and fro there. */
const NEAR_M = 70, SOLID_M = 110, LET_GO_M = 150;
const MOTES = 60;
/** Where the way in opens on the sea, on its own +x. */
const WAY_FAR = 14;
/** What rises out of its crown, and is seen from every side; and how far up. */
const PLUME = 34, RISES_M = 15;
const halo = once(() => patch(2.4));
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

function shape(b: Baked) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(b.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(b.normal, 3, true));
  g.setAttribute('tone', new THREE.BufferAttribute(b.color, 3, true)); g.setAttribute('lit', new THREE.BufferAttribute(b.lit, 4, true));
  g.setIndex(new THREE.BufferAttribute(b.index, 1));
  return g;
}
/** The day as it falls through the crown, wider the further down. */
const shaft = once(() => {
  const p: number[] = [], v3: number[] = [], n: number[] = [], index: number[] = [], sides = 40, down = 10, top = 11.5;
  for (let j = 0; j <= down; j++) for (let i = 0; i <= sides; i++) {
    const v = j / down, a = (i / sides) * Math.PI * 2, r = SKYLIGHT.r * (0.92 + 0.5 * v);
    p.push(SKYLIGHT.x + Math.cos(a) * r - 1.6 * v, top - v * (top + 0.2), SKYLIGHT.z + Math.sin(a) * r + 0.7 * v); v3.push(v, a); n.push(Math.cos(a), 0, Math.sin(a));
    if (j < down && i < sides) { const q = j * (sides + 1) + i; index.push(q, q + 1, q + sides + 1, q + 1, q + sides + 2, q + sides + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(v3, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(index);
  return g;
});

export function BlueGrottos({ grotto }: { grotto: Grottos }) {
  const [near, setNear] = useState<Grotto | null>(null), [close, setClose] = useState(false);
  useFrame(({ camera }) => {
    const g = grotto.near(), by = !!g && Math.hypot(g.x - camera.position.x, g.z - camera.position.z) < (close ? LET_GO_M : SOLID_M);
    if (g !== near) setNear(g);
    if (by !== close) setClose(by);
  });
  return near && <BlueGrotto key={near.key} at={near} solid={close} since={grotto.since} />;
}

type Rock = ReturnType<typeof grottoRock>;
/** What one cannot swim through, a piece of it more each frame, and its shell. */
function Solid({ pieces }: { pieces: Rock['solid'] }) {
  const [n, setN] = useState(1);
  useFrame(() => { if (n < pieces.length) setN(n + 1); });
  return (
    <RigidBody type="fixed" colliders={false}>
      {pieces.slice(0, n).map(({ points, faces }, i) => <TrimeshCollider key={i} args={[points, faces]} />)}
      <CuboidCollider args={[0.75, 0.4, 0.85]} position={[PEARL_AT.x + 0.55, PEARL_AT.y + 0.35, PEARL_AT.z]} />
    </RigidBody>
  );
}

/** One of them. `since` says how long ago its pearl was taken, seconds: Infinity for before this visit, -1 for still there. */
export function BlueGrotto({ at, solid, since = () => -1 }: { at: Grotto; solid: boolean; since?: (g: Grotto) => number }) {
  const [rock, setRock] = useState<{ g: THREE.BufferGeometry; solid: Rock['solid'] } | null>(null), pool = useMemo<Pool>(() => ({ woken: 0, night: 1 }), []), shine = useMemo<Shine>(() => ({ pearl: 1 }), []);
  const stone = useMemo(() => grottoStone(pool), [pool]), shell = useMemo(() => pearlShell(shine), [shine]), inside = useRef<THREE.Group>(null), motes = useRef<THREE.InstancedMesh>(null), glow = useRef<THREE.Mesh>(null), gap = useRef<THREE.Mesh>(null);
  const m = useMemo(() => ({ shaft: fallingLight(), mote: light('#8FF3FF', 0.8), pearl: light('#9FE6FF', 0.6), gap: light('#3FC8FF', 0.5), door: light('#37C4FF', 0.4) }), []), door = useRef<THREE.Mesh>(null), plume = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    let on = true, mine: THREE.BufferGeometry | null = null;
    void Promise.all([workOf('grotto'), surfacesHere(['rock'])]).then(([b]) => { if (on) setRock({ g: mine = shape(b), solid: b.solid }); });
    return () => { on = false; mine?.dispose(); };
  }, []);
  useEffect(() => {
    const own = water.den.value as THREE.Vector4;
    own.set(at.x, at.z, INNER[2][1] + 1.2, 0);
    return () => { own.set(1e6, 1e6, 1, 0); };
  }, [at]);
  useEffect(() => () => { shell.drop(); stone.dispose(); for (const it of Object.values(m)) it.dispose(); }, [shell, stone, m]);
  useFrame(({ camera }, frameDelta) => {
    const dt = worldDelta(frameDelta), t = worldNow() / 1000, ago = since(at), far = Math.hypot(camera.position.x - at.x, camera.position.z - at.z), dark = useGameStore.getState().isDay === false, taken = ago >= 0, ease = Math.min(1, dt * 1.2);
    // The pearl taken, all the pool wakes: a wave of light that stays.
    pool.woken += ((taken ? 1 : 0) + (taken && ago < 5 ? Math.sin((ago / 5) * Math.PI) * 1.6 : 0) - pool.woken) * ease;
    (water.den.value as THREE.Vector4).w = (0.55 + 0.75 * pool.woken + 0.08 * Math.sin(t * 0.7)) * (dark ? 0.8 : 1);
    if (gap.current) { gap.current.visible = far > 12; gap.current.quaternion.copy(at_(at)).invert().multiply(camera.quaternion); gap.current.scale.set(0.8 + far * 0.013, 1.7 + far * 0.023, 1); m.gap.opacity = dark ? 0.7 : 0.55; }
    if (door.current) { door.current.visible = far < NEAR_M; m.door.opacity = 0.42 + 0.1 * Math.sin(t * 1.3); }
    const up = plume.current;
    if (up) {
      _q.copy(at_(at)).invert().multiply(camera.quaternion);
      for (let i = 0; i < PLUME; i++) {
        const k = (t * (0.035 + 0.03 * roll(i, 21)) + roll(i, 22)) % 1, a = roll(i, 23) * 6.283 + k * 2.2, r = 0.5 + 1.1 * roll(i, 24) + k * 1.8;
        up.setMatrixAt(i, _m.compose(_p.set(SKYLIGHT.x + Math.cos(a) * r, 11.5 + k * RISES_M, SKYLIGHT.z + Math.sin(a) * r), _q, _s.setScalar((0.09 + 0.0042 * far) * Math.sin(Math.PI * Math.min(1, k * 1.15)) * (0.5 + roll(i, 25)) * (dark ? 1.2 : 1))));
      }
      up.instanceMatrix.needsUpdate = true;
    }
    if (inside.current) inside.current.visible = far < NEAR_M;
    if (far > NEAR_M) return;
    m.shaft.color.set(dark ? '#8FB4FF' : '#FFF0C8').multiplyScalar(dark ? 0.14 : 0.42);
    shell.open(taken ? 1 : 0.62 + 0.1 * Math.sin(t * 0.8));
    shell.pearl.visible = !taken;
    shine.pearl += ((taken ? 0.12 : 1) - shine.pearl) * ease;
    if (glow.current) { glow.current.visible = !taken; glow.current.quaternion.copy(at_(at)).invert().multiply(camera.quaternion); m.pearl.opacity = 0.4 + 0.1 * Math.sin(t * 1.7); }
    const it = motes.current;
    if (!it) return;
    _q.copy(at_(at)).invert().multiply(camera.quaternion);
    for (let i = 0; i < MOTES; i++) {
      const a = roll(i, 1) * 6.283 + t * (0.03 + 0.05 * roll(i, 2)), r = 1 + 6.4 * roll(i, 3), high = 0.3 + ((roll(i, 4) * 7 + t * (0.06 + 0.1 * roll(i, 5))) % 7), k = Math.max(0, Math.sin(t * (0.5 + roll(i, 6)) + i));
      it.setMatrixAt(i, _m.compose(_p.set(Math.cos(a) * r * (1 - high / 14), high, Math.sin(a) * r * (1 - high / 14)), _q, _s.setScalar((0.02 + 0.045 * k) * (1 + pool.woken))));
    }
    it.instanceMatrix.needsUpdate = true;
  });
  return (
    <group name="blue-grotto" position={[at.x, SEA_LEVEL, at.z]} rotation={[0, at.yaw, 0]}>
      {rock && <mesh geometry={rock.g} material={stone} castShadow receiveShadow />}
      <mesh ref={gap} geometry={halo()} material={m.gap} position={[-12.2, 3.4, 1.2]} renderOrder={4} />
      <mesh ref={door} geometry={halo()} material={m.door} position={[WAY_FAR, WAY_IN.y, WAY_IN.z]} rotation={[0, Math.PI / 2, 0]} scale={[WAY_IN.wide * 1.7, WAY_IN.high * 1.8, 1]} renderOrder={4} />
      <instancedMesh ref={plume} args={[halo(), m.mote, PLUME]} frustumCulled={false} renderOrder={4} />
      <group ref={inside}>
        <mesh geometry={shaft()} material={m.shaft} renderOrder={4} />
        <primitive object={shell.group} position={[PEARL_AT.x, PEARL_AT.y - 0.05, PEARL_AT.z]} rotation={[0, -Math.PI / 2 - 0.2, 0]} scale={1.5} />
        <mesh ref={glow} geometry={halo()} material={m.pearl} position={[PEARL_AT.x + 0.6, PEARL_AT.y + 0.4, PEARL_AT.z]} scale={0.5} renderOrder={4} />
        <instancedMesh ref={motes} args={[halo(), m.mote, MOTES]} frustumCulled={false} renderOrder={4} />
        <PooledLight position={[PEARL_AT.x + 1.9, PEARL_AT.y + 1.7, PEARL_AT.z]} color="#8fdcff" intensity={5} distance={9} decay={1.6} />
        <PooledLight position={[1.5, 1.2, 0]} color="#22b4ff" intensity={16} distance={15} decay={1.4} />
      </group>
      {solid && rock && <Solid pieces={rock.solid} />}
    </group>
  );
}
const _turn = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const at_ = (g: Grotto) => _turn.setFromAxisAngle(UP, g.yaw);
