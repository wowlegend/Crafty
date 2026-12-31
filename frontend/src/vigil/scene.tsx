// scene.tsx: what is seen of a night that is held (run.ts): the dark round the fire (TheDark.tsx), and the things to burn, lying, on a shoulder or in the air.
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { fightLook } from '../fight/fightView.ts';
import { type Fuel, type Load } from '../game/vigil.ts';
import { realDelta, worldNow } from '../game/worldClock.ts';
import { light, patch } from '../missions/glows.ts';
import { Worn, type Look } from '../missions/pieces.tsx';
import { rockShape } from '../missions/rocks.ts';
import { FALL_MS } from '../missions/secrets/stars.ts';
import { OneStar } from '../missions/secrets/StarsView.tsx';
import { me, players } from '../net/players.ts';
import { makeLightRequest, registerPooledLight } from '../render/lightPool.tsx';
import { useGameStore } from '../store/useGameStore.tsx';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.ts';
import { flight } from './arc.ts';
import { vigilOf } from './record.ts';
import { TheDark } from './TheDark.tsx';

const once = <T,>(make: () => T) => { let had: T | null = null; return () => (had ??= make()); };

const BARK: Look = { kind: 'bark', color: '#8A6A4C' }, SAWN: Look = { kind: 'wood', color: '#E0B47A' }, HORN: Look = { kind: 'marble', color: '#E9DCC0', rough: 0.45 }, ROOT: Look = { kind: 'bark', color: '#5B4636' };
const LONG_M = 2.1, THICK_M = 0.24;
const trunk = once(() => new THREE.CylinderGeometry(THICK_M * 0.88, THICK_M, LONG_M, 18, 1, true).rotateX(Math.PI / 2));
/** The cut end: bark, then the pale wood in rings. */
const RINGS_OF: readonly (readonly [number, number, Look])[] = [[0.9, 0.03, { kind: 'bark', color: '#5E4632' }], [0.78, 0.036, SAWN], [0.56, 0.042, { kind: 'wood', color: '#B98650' }], [0.5, 0.048, SAWN], [0.27, 0.054, { kind: 'wood', color: '#B98650' }], [0.2, 0.06, SAWN]];
const sawn = RINGS_OF.map(([r, thick]) => once(() => new THREE.CylinderGeometry(THICK_M * r, THICK_M * r, thick, 18).rotateX(Math.PI / 2)));
const snag = once(() => new THREE.CylinderGeometry(0.05, 0.075, 0.34, 9).translate(0, 0.17, 0));
/** A horn as long as an arm, in a curl. */
const horn = once(() => {
  const way = new THREE.CatmullRomCurve3([[0, 0, -0.72], [0, 0.1, -0.35], [0, 0.32, 0], [0, 0.72, 0.18], [0, 1.08, 0.02]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const g = new THREE.TubeGeometry(way, 30, 0.2, 14, false), p = g.getAttribute('position'), mid = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { const u = Math.floor(i / 15) / 30, k = Math.max(0.03, (1 - u) ** 0.8) * (1 + 0.05 * Math.sin(u * 70)); way.getPointAt(u, mid); p.setXYZ(i, mid.x + (p.getX(i) - mid.x) * k, mid.y + (p.getY(i) - mid.y) * k, mid.z + (p.getZ(i) - mid.z) * k); }
  g.computeVertexNormals();
  return g.translate(0, -0.2, 0.2);
});
const coal = once(() => light('#FF7A2A', 0.85)), halo = once(() => light('#FFB43A', 0.6)), soft = once(() => patch(2)), ember = once(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 0.42, 0.08), toneMapped: false, fog: false }));

function Body({ kind }: { kind: Fuel }) {
  if (kind === 'log') return (
    <group>
      <Worn geometry={trunk()} look={BARK} />
      {[1, -1].map((end) => RINGS_OF.map(([, , look], i) => <Worn key={`${end} ${i}`} geometry={sawn[i]!()} look={look} position={[0, 0, (end * LONG_M) / 2]} />))}
      <Worn geometry={snag()} look={BARK} position={[0.1, 0.16, 0.72]} rotation={[0.35, 0, -0.5]} />
    </group>
  );
  if (kind === 'horn') return <group><Worn geometry={horn()} look={HORN} /><Worn geometry={rockShape(3)} look={ROOT} position={[0, -0.2, -0.5]} scale={0.26} /></group>;
  return <mesh geometry={rockShape(5)} material={ember()} scale={0.26} />;
}

/** Whatever shines of it: a lord's ember, and a star in the hand. */
function Shine({ of, color, far }: { of: RefObject<THREE.Group | null>; color: string; far: number }) {
  const glow = useRef<THREE.Mesh>(null), request = useRef(makeLightRequest());
  useEffect(() => { request.current.color.set(color); const off = registerPooledLight(request.current); return () => { off(); }; }, [color]);
  useFrame(({ camera }) => {
    if (!of.current || !glow.current) return;
    const beat = 1 + 0.08 * Math.sin(worldNow() / 210);
    glow.current.position.copy(of.current.position); glow.current.quaternion.copy(camera.quaternion); glow.current.scale.setScalar(far * 0.12 * beat);
    Object.assign(request.current, { anchor: of.current, intensity: 6 * beat, distance: far, decay: 1.4 });
  });
  return <mesh ref={glow} geometry={soft()} material={color === '#FF7A2A' ? coal() : halo()} renderOrder={6} />;
}

const _d = new THREE.Vector3();
function One({ load }: { load: Load }) {
  const root = useRef<THREE.Group>(null), last = useRef(load);
  last.current = load;
  // It comes down once, on the page that first hears of it.
  const born = useMemo(() => worldNow(), []);
  const stars = useMemo(() => ({ age: () => worldNow() - born, gone: () => (last.current.by === null && !last.current.n ? -1 : 1e9) }), [born]);
  const s = useMemo(() => { const a = load.id * 2.4; return { key: `vigil-${load.id}`, x: load.x, y: load.y, z: load.z, dx: Math.sin(a), dz: Math.cos(a), falls: 0, ends: 0 }; }, [load.id, load.x, load.y, load.z]);
  const falls = load.kind === 'star' && load.by === null && !load.n;
  useFrame(({ camera }) => {
    const g = root.current, o = last.current;
    if (!g) return;
    const now = worldNow();
    if (o.by !== null) {
      const own = me(), p = own.id === o.by ? own : players().find((q) => q.id === o.by);
      g.visible = !!p;
      if (!p) return;
      const out = p !== own || fightLook.out > 0.35, turn = p !== own ? p.yaw ?? 0 : out ? fightLook.turned : Math.atan2(-camera.getWorldDirection(_d).x, -_d.z), sx = Math.cos(turn), sz = -Math.sin(turn), fx = -Math.sin(turn), fz = -Math.cos(turn);
      // Whoever is seen from outside has a log across both shoulders: along the look it would be a disc before their head. By their own eyes it lies on the right one.
      const across = out && o.kind === 'log', at = across ? { side: 0.12, up: -0.54, fore: -0.14 } : o.kind === 'log' ? { side: 0.34, up: 0.02, fore: 0.1 } : { side: 0.46, up: -0.12, fore: 0.5 };
      g.position.set(p.x + sx * at.side + fx * at.fore, p.y + at.up + Math.sin(now / 160) * 0.012, p.z + sz * at.side + fz * at.fore);
      g.rotation.set(across ? 0.14 : o.kind === 'log' ? 0.1 : 0, turn + (across ? 1.35 : 0), 0, 'YXZ');
      return;
    }
    g.visible = !falls || now - born > FALL_MS;
    const u = flight.share(o, now);
    if (u < 1 && o.from && o.ms) {
      const at = flight.at(o.from, o, o.ms, u);
      g.position.set(at.x, at.y, at.z);
      g.rotation.set(u * 9, Math.atan2(o.x - o.from.x, o.z - o.from.z), 0, 'YXZ');
    } else {
      g.position.set(o.x, o.y + (o.kind === 'log' ? THICK_M - 0.32 : o.kind === 'horn' ? -0.05 : 0.45 + Math.sin(now / 500) * 0.06), o.z);
      g.rotation.set(0, o.id * 1.7 + o.n, 0, 'YXZ');
    }
  });
  if (falls) return <OneStar s={s} stars={stars} />;
  return (
    <>
      <group ref={root} name={`vigil-${load.kind}`}>{load.kind === 'star' ? <mesh geometry={rockShape(7)} material={starry()} scale={0.24} /> : <Body kind={load.kind} />}</group>
      {load.kind === 'heart' && <Shine of={root} color="#FF7A2A" far={15} />}
      {load.kind === 'star' && <Shine of={root} color="#FFD27A" far={20} />}
    </>
  );
}
const starry = once(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.3, 0.9), toneMapped: false, fog: false }));

/** The fire as it has grown: light about it that reaches further at each step. */
function Grown() {
  const request = useRef(makeLightRequest()), at = useRef<THREE.Group>(null), big = useRef(0);
  useEffect(() => { request.current.color.set('#FFB050'); const off = registerPooledLight(request.current); return () => { off(); }; }, []);
  useFrame((_, dt) => {
    const v = vigilOf(), s = useGameStore.getState();
    if (!v || !at.current) return;
    big.current += (v.step * Math.max(0, s.hearthFlame ?? 1) - big.current) * Math.min(1, realDelta(dt) * 1.5);
    Object.assign(request.current, { anchor: at.current, intensity: big.current * 1.7, distance: 12 + big.current * 5, decay: 1.2 });
  });
  return <group ref={at} position={[HEARTH_BRAZIER.x, HEARTH_Y + 2.6, HEARTH_BRAZIER.z]} />;
}

export function VigilWorld() {
  const v = useGameStore((s) => vigilOf(s));
  if (!v) return null;
  return <><TheDark /><Grown />{v.loads.map((o) => <One key={o.id} load={o} />)}</>;
}
