// scene.tsx: what is seen of a night that is held (run.ts): the edge of the dark round the fire, and the things to burn, lying, on a shoulder or in the air.
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { positionLocal, positionWorld, cameraPosition, smoothstep, texture, uniform, uv, vec2, vec3, vec4, length } from 'three/tsl';
import { fightLook } from '../fight/fightView.ts';
import { lightOf, RINGS, ringOf, type Fuel, type Load } from '../game/vigil.ts';
import { realDelta, worldNow } from '../game/worldClock.ts';
import { light, patch } from '../missions/glows.ts';
import { eyesPicture, smokePicture } from '../missions/maps/props/pictures.ts';
import { Worn, type Look } from '../missions/pieces.tsx';
import { rockShape } from '../missions/rocks.ts';
import { FALL_MS } from '../missions/secrets/stars.ts';
import { OneStar } from '../missions/secrets/StarsView.tsx';
import { me, players } from '../net/players.ts';
import { makeLightRequest, registerPooledLight } from '../render/lightPool.tsx';
import { dark, PITCH } from '../render/vigilDark.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Float } from '../types/nodes.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.ts';
import { flight } from './arc.ts';
import { vigilOf } from './record.ts';

/** How far the dark has gone back once the fire is whole: past all land. */
const GONE_M = 5000;
const once = <T,>(make: () => T) => { let had: T | null = null; return () => (had ??= make()); };

/** A wall a metre in radius and one tall: its foot far under the land, so that no valley shows light beneath it. */
const wall = once(() => new THREE.CylinderGeometry(1, 1, 1, 128, 6, true).translate(0, 0.5, 0));
const wallLook = once(() => {
  const t = uniform(0), up = uniform(0.5), wide = uniform(46), m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false });
  const at = uv(), round = (wide as unknown as Float).div(46).pow(0.62).mul(9).round(), v = positionLocal.y as unknown as Float, foot = up as unknown as Float; // the billows grow as it widens, but less, so that more of them stand there
  // Black smoke going up: two sheets of it, the finer one faster, thick at the ground and in tongues at the top.
  // Some of it stands twice as high as the rest, and slowly that is another part.
  const high = texture(smokePicture(), vec2(at.x.mul(3).add(t.mul(0.0015)), t.mul(0.004))).a.mul(1.15).add(0.45) as unknown as Float;
  const h = v.sub(foot).div(foot.oneMinus()).div(high), a = texture(smokePicture(), vec2(at.x.mul(round).add(t.mul(0.006)), h.mul(0.4).sub(t.mul(0.014)))), b = texture(smokePicture(), vec2(at.x.mul(round.mul(2)).sub(t.mul(0.011)), h.mul(0.8).sub(t.mul(0.036))));
  // Where it stands in columns, so that a tongue hangs together with what it comes from.
  const pillar = texture(smokePicture(), vec2(at.x.mul(round).add(t.mul(0.004)).add(a.a.mul(0.03)), t.mul(0.009))).a;
  const thick = a.a.mul(0.36).add(b.a.mul(0.22)).add(pillar.mul(0.42)) as unknown as Float, whole = smoothstep(h.mul(1.02).sub(0.12), h.mul(1.02).add(0.13), thick.sub(h.mul(0.1))) as unknown as Float;
  const near = smoothstep(1.5, 9, length(positionWorld.sub(cameraPosition)));
  const lit = smoothstep(0.17, 0.5, a.r.mul(0.6).add(b.r.mul(0.4))).mul(smoothstep(-0.4, 0.05, h)), rim = whole.mul(whole.oneMinus()).mul(4).mul(smoothstep(0.1, 0.5, h));
  m.name = 'the dark\u2019s edge';
  m.colorNode = vec4(vec3(...PITCH).add(vec3(0.034, 0.016, 0.082).mul(lit)).add(vec3(0.15, 0.05, 0.36).mul(rim)), whole.mul(near.mul(0.75).add(0.25))) as unknown as Node<'vec4'>;
  return { m, t, up, wide };
});

function Edge() {
  const mesh = useRef<THREE.Mesh>(null), look = wallLook();
  useEffect(() => { const v = vigilOf(); if (v) dark.r = Math.min(GONE_M, ringOf(v.step)); }, []);
  useFrame((_, dt) => {
    const v = vigilOf(), g = mesh.current;
    if (!v || !g) return;
    const s = useGameStore.getState(), to = Math.min(GONE_M, lightOf(v.step, s.hearthFlame, s.isDay)), d = realDelta(dt);
    // It gives way as if pushed, creeps in on a fire that burns down, and is back at once where one went out.
    if (Math.abs(dark.r - to) < 0.05) dark.r = to; else dark.r += (to - dark.r) * Math.min(1, d * (to > dark.r ? 0.9 : v.out === null && !s.isDay ? 0.5 : 1.6));
    const tall = 20 + dark.r * 0.2, deep = 46;
    g.visible = dark.r < RINGS[RINGS.length - 1] * 2;
    g.position.set(HEARTH_BRAZIER.x, HEARTH_Y - deep, HEARTH_BRAZIER.z);
    g.scale.set(dark.r + 5, deep + tall, dark.r + 5);
    look.up.value = (deep + 3) / (deep + tall); look.wide.value = dark.r; look.t.value = worldNow() / 1000;
  });
  return <mesh ref={mesh} geometry={wall()} material={look.m} renderOrder={3} frustumCulled={false} name="vigil-dark" />;
}

const eyeLook = once(() => new THREE.MeshBasicMaterial({ map: eyesPicture(), color: new THREE.Color(1.5, 2.2, 1.1), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
const pane = once(() => new THREE.PlaneGeometry(1, 0.5));
const WATCHERS = 6, STARE_MS = 7000, SHY_M = 15;
/** Something looks in from the dark by night, blinks, and is gone when anybody comes near. */
function Watchers() {
  const all = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    const g = all.current, s = useGameStore.getState();
    if (!g) return;
    g.visible = !s.isDay && Number.isFinite(ringOf(vigilOf(s)?.step ?? 0));
    if (!g.visible) return;
    const now = worldNow();
    g.children.forEach((eyes, i) => {
      const at = now + i * 2917, turn = Math.floor(at / STARE_MS), u = (at % STARE_MS) / STARE_MS, a = (turn * 2.399 + i * 1.71) % (Math.PI * 2), r = dark.r + 2 + ((turn * 7 + i * 3) % 5);
      if (eyes.userData.turn !== turn) { eyes.userData.turn = turn; eyes.position.set(HEARTH_BRAZIER.x + Math.cos(a) * r, 0, HEARTH_BRAZIER.z + Math.sin(a) * r); eyes.position.y = (s.getMobGroundLevel?.(eyes.position.x, eyes.position.z) ?? HEARTH_Y) + 1 + (turn * 5 + i) % 3 * 0.7; }
      const blink = Math.min(1, Math.abs(((u * 3.1 + i * 0.37) % 1) - 0.5) * 30), open = Math.min(1, u * 9, (1 - u) * 9) * blink * (camera.position.distanceTo(eyes.position) > SHY_M ? 1 : 0);
      eyes.scale.set(0.95 + (i % 3) * 0.3, Math.max(0.001, open) * (0.95 + (i % 3) * 0.3), 1);
      eyes.quaternion.copy(camera.quaternion);
    });
  });
  return <group ref={all}>{Array.from({ length: WATCHERS }, (_, i) => <mesh key={i} geometry={pane()} material={eyeLook()} renderOrder={4} />)}</group>;
}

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
  return <><Edge /><Watchers /><Grown />{v.loads.map((o) => <One key={o.id} load={o} />)}</>;
}
