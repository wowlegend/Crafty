// CarpView.tsx: the gold carp at the foot of a waterfall (carp.ts): they leap at it one after another and are thrown back, with a glow under them where
// the water meets the lake; and when somebody leaps with them, all of them go up round that one to the top.
import { useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { worldNow } from '../../game/worldClock.ts';
import { FISH_BY_ID, type FishId } from '../../fishing/fish.ts';
import { fishGeometry, fishMaterial, wriggle } from '../../fishing/fishModel.ts';
import { me } from '../../net/players.ts';
import { show } from '../../powers/stage.ts';
import { once } from '../mend/Seal.tsx';
import type { Carp } from './carp.ts';
import { CARP_SEEN_M } from './carp.ts';
import { leapAt, type Gate } from './carpWay.ts';
import { light, patch } from '../glows.ts';
import { useOwn } from '../ownStuff.ts';
import { roll, smooth } from '../../utils/maths.ts';

const MANY = 13, KOI: FishId = 'emberkoi', RINGS_M = 60;
/** A leap at the fall: how long one carp takes from one to the next, seconds, and which share of that it is out of the water. */
const EVERY = [2.6, 4.4] as const, OUT = 0.42;
const shape = once(() => fishGeometry({ ...FISH_BY_ID[KOI]!.body, back: '#E8730C', side: '#FFB52E', belly: '#FFF0BE', mark: '#FFF7E0' }));
const skin = once(() => fishMaterial({ emissive: new THREE.Color('#FF9A1F'), emissiveIntensity: 0.55 }));
const halo = once(() => patch(2.2)), pool = once(() => patch(1.7).rotateX(-Math.PI / 2));

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, -1), _side = new THREE.Vector3(), _up = new THREE.Vector3(), _w = { x: 0, y: 0, z: 0 };

/** Where carp `i` is and which way it goes at `t`: false while it is under water. `k`: how far through its leap. */
function idle(g: Gate, i: number, t: number): number {
  const every = EVERY[0] + (EVERY[1] - EVERY[0]) * roll(i, 1), n = t / every + roll(i, 2), k = (n - Math.floor(n)) / OUT, turn = Math.floor(n);
  if (k >= 1) return -1;
  // From some way out on the lake, up against the water, and down again nearer to where it came from.
  const aside = (roll(i, 3 + (turn % 7)) - 0.5) * 11, from = 5.5 + 3 * roll(i, 4), high = 2.6 + 6.2 * roll(i, 11 + (turn % 5)) ** 1.6, near = 0.4, back = 2.6 + 2 * roll(i, 5);
  const at = (u: number, o: THREE.Vector3) => { const far = u < 0.55 ? from + (near - from) * smooth(u / 0.55) : near + (back - near) * ((u - 0.55) / 0.45); return o.set(g.foot.x + g.out.x * far - g.out.z * aside, g.foot.y - 0.5 + high * 4 * u * (1 - u), g.foot.z + g.out.z * far + g.out.x * aside); };
  at(k, _p); at(Math.min(1, k + 0.03), _v).sub(_p);
  return k;
}
/** Carp `i` of those that go up round whoever leaps. */
function risen(g: Gate, i: number, t: number) {
  const t0 = t - 0.5 + roll(i, 6) * 0.9, turn = i * 2.4 + t * (2 + roll(i, 7)), wide = 1.5 + 1.5 * roll(i, 8);
  leapAt(g, t0, _w); _p.set(_w.x, _w.y, _w.z);
  leapAt(g, t0 + 0.06, _w); _v.set(_w.x, _w.y, _w.z).sub(_p);
  if (_v.lengthSq() < 1e-6) _v.set(0, 1, 0);
  _up.copy(_v).normalize(); _side.set(-g.out.z, 0, g.out.x); _s.crossVectors(_up, _side);
  _p.addScaledVector(_side, Math.cos(turn) * wide).addScaledVector(_s, Math.sin(turn) * wide);
}

function Shoal({ g, carp }: { g: Gate; carp: Carp }) {
  const fish = useRef<THREE.InstancedMesh>(null), glow = useRef<THREE.Mesh>(null), under = useRef<THREE.Mesh>(null), wet = useRef<number[]>([]);
  const m = useOwn(() => ({ glow: light(), under: light('#FFB43A') }));
  useFrame(({ camera }) => {
    if (!fish.current || !glow.current || !under.current) return;
    const t = worldNow() / 1000, up = carp.leaping(), with_ = up?.g === g ? up : null, off = Math.hypot(camera.position.x - g.foot.x, camera.position.z - g.foot.z), there = smooth((CARP_SEEN_M - off) / 80), p = me();
    wriggle(shape(), t * 13, 0.16);
    // From far off they are drawn larger than they are: a glint is what is seen first.
    const size = 1.5 * Math.max(1, off / 90) * there;
    for (let i = 0; i < MANY; i++) {
      const k = with_ ? 1 : idle(g, i, t);
      if (with_) risen(g, i, with_.t);
      if (k < 0) _s.setScalar(0); else { _s.setScalar(size * (0.75 + 0.5 * roll(i, 9))); _q.setFromUnitVectors(_z, _v.normalize()); }
      // Rings where one leaves the water and where it comes down: a friend's page has carp of its own, and is told of none.
      const was = wet.current[i] ?? -1;
      if (!with_ && off < RINGS_M && (was < 0) !== (k < 0) && p.y < g.foot.y + 40) show('ring', 'frost', { x: _p.x, y: g.foot.y + 0.12, z: _p.z }, 600, 0.9).told = true;
      wet.current[i] = k;
      fish.current.setMatrixAt(i, _m.compose(_p, _q, _s));
    }
    fish.current.instanceMatrix.needsUpdate = true;
    const beat = 0.8 + 0.2 * Math.sin(t * 1.7);
    if (with_) { leapAt(g, with_.t, _w); glow.current.position.set(_w.x, _w.y, _w.z); } else glow.current.position.set(g.foot.x + g.out.x, g.foot.y + 1.5, g.foot.z + g.out.z);
    glow.current.quaternion.copy(camera.quaternion);
    glow.current.scale.setScalar(with_ ? 3.6 : 7 + off * 0.012);
    m.glow.opacity = (with_ ? 0.2 : 0.3) * beat * there;
    under.current.position.set(g.foot.x + g.out.x * 3, g.foot.y + 0.14, g.foot.z + g.out.z * 3);
    m.under.opacity = 0.42 * beat * there * smooth((160 - off) / 60);
    under.current.visible = m.under.opacity > 0.01;
  });
  return (
    <group>
      <instancedMesh ref={fish} args={[shape(), skin(), MANY]} frustumCulled={false} />
      <mesh ref={glow} geometry={halo()} material={m.glow} frustumCulled={false} renderOrder={4} />
      <mesh ref={under} geometry={pool()} material={m.under} scale={8.5} renderOrder={2} />
    </group>
  );
}

export function LeapingCarp({ carp }: { carp: Carp }) {
  const [near, setNear] = useState(carp.near);
  useFrame(() => { if (carp.near() !== near) setNear(carp.near()); });
  return <>{near.map((g) => <Shoal key={g.key} g={g} carp={carp} />)}</>;
}
