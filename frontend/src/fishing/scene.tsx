// scene.tsx: fishing as a player sees it. FishingAir is in the world: the line, the float on the waves, the shadow that
// comes to it, the splashes, and the fish on its way to the hand. FishingView is the rod, in the hands' own scene. A friend's
// line is the same one, off a rod in their own hand (FriendRod.tsx).
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { GameMethods } from '../GameMethods';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { getToonGradient } from '../render/characterStyle.js';
import { handAnchors, installValueFloor, VIEWMODEL } from '../render/viewmodel.js';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { seaFaceAt } from '../world/seaFace.ts';
import { FISH_BY_ID, type CatchId } from './fish.ts';
import { fishGeometry, wriggle } from './fishModel.js';
import { fishPose, SHOWN_S, type FishPose } from './fishPose.ts';
import type { Cast, Phase } from './line.ts';
import Serpent from './SerpentView.tsx';

const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
const LINKS = 26, ROD_M = 1.5;
/** The pieces of a rod, and what each is painted. */
export const ROD = 9, CANE = (i: number) => (i < 2 ? '#5A3524' : i % 3 === 2 ? '#E8B45A' : '#B5793C');
const TAUT = new THREE.Color('#FF4A1C');

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _d = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _c = new THREE.Color(), _e = new THREE.Euler();
const _z = new THREE.Vector3(0, 0, 1), _y = new THREE.Vector3(0, 1, 0);

/** The rod's tip in the world: it is drawn by the hands' own lens, so its place is carried across to the world's. */
function tipInWorld(camera: THREE.PerspectiveCamera, out: THREE.Vector3) {
  const k = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.tan(THREE.MathUtils.degToRad(VIEWMODEL.fov) / 2);
  return out.set(fishPose.tip.x * k, fishPose.tip.y * k, fishPose.tip.z).applyMatrix4(camera.matrixWorld);
}

function floatGeometry() {
  const g = new THREE.LatheGeometry([[0, -0.2], [0.035, -0.12], [0.09, -0.02], [0.1, 0.04], [0.075, 0.12], [0.02, 0.17], [0.014, 0.34], [0, 0.35]].map(([x, y]) => new THREE.Vector2(x, y)), 14);
  const p = g.getAttribute('position'), col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { c.set(p.getY(i) > 0.05 ? (p.getY(i) > 0.18 ? '#FFD98A' : '#FF5A2E') : '#F6F0E2'); col.set([c.r, c.g, c.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function flotsamGeometry(id: string) {
  const parts: [THREE.BufferGeometry, [number, number, number], string][] = id === 'soggyboot'
    ? [[new THREE.CapsuleGeometry(0.13, 0.26, 4, 10), [0, 0.12, 0.12], '#6B4A2E'], [new THREE.CapsuleGeometry(0.11, 0.3, 4, 10).rotateX(Math.PI / 2), [0, -0.12, -0.06], '#5A3C24'], [new THREE.CylinderGeometry(0.155, 0.155, 0.06, 12), [0, 0.34, 0.12], '#8A6A44']]
    : [[new THREE.CapsuleGeometry(0.13, 0.24, 4, 12), [0, -0.06, 0], '#3E8E6E'], [new THREE.CylinderGeometry(0.045, 0.06, 0.2, 10), [0, 0.26, 0], '#3E8E6E'], [new THREE.CylinderGeometry(0.05, 0.045, 0.09, 8), [0, 0.38, 0], '#C99A5E']];
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  for (const [g0, at, hex] of parts) {
    const g = g0.translate(...at).toNonIndexed(), c = new THREE.Color(hex);
    pos.push(...g.getAttribute('position').array); nor.push(...g.getAttribute('normal').array);
    for (let i = 0; i < g.getAttribute('position').count; i++) col.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** What is on screen between frames. */
interface Seen {
  phase: Phase | null;
  /** The catch's model, whose it is, seconds it has been shown, and where it is. */
  model: THREE.BufferGeometry | null;
  id: string | null;
  shown: number;
  fishAt?: THREE.Vector3;
  /** Seconds to a running fish's next splash. */
  next: number;
}

/** Whose line it is: what is on it, where the tip of their rod is, where they look at what they caught, and what that is. */
export interface Angler {
  pose: Pick<FishPose, 'cast' | 'from' | 'fx' | 'fy' | 'fz'>;
  tip(camera: THREE.PerspectiveCamera, out: THREE.Vector3): void;
  /** Writes the place into `at` and the way they are turned into `turn`. */
  holds(camera: THREE.PerspectiveCamera, at: THREE.Vector3, turn: THREE.Quaternion): void;
  card(): { id: CatchId; cm: number } | null;
  /** The cast's own frame, before it is drawn. */
  step?(dt: number): void;
}
const own: Angler = {
  pose: fishPose, tip: tipInWorld, card: () => useGameStore.getState().fishCard, step: (dt) => GameMethods.fishing?.step(dt),
  holds(cam, at, turn) { at.set(0.02, -0.13, -1.25).applyMatrix4(cam.matrixWorld); turn.copy(cam.quaternion); },
};

export function FishingAir() {
  const monster = useGameStore((s) => s.fishMonster);
  return <group name="fishing-air"><LineOut by={own} />{monster && <Serpent pose={fishPose} />}</group>;
}

export function LineOut({ by }: { by: Angler }) {
  const { pose } = by;
  const line = useRef<THREE.InstancedMesh>(null), float = useRef<THREE.Mesh>(null), shade = useRef<THREE.Mesh>(null), fish = useRef<THREE.Mesh>(null);
  const kit = useMemo(() => ({
    float: floatGeometry(),
    disc: new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2),
    floatMat: new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: getToonGradient() }),
    fishMat: new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: getToonGradient(), side: THREE.DoubleSide }),
    lineMat: new THREE.MeshBasicMaterial({ toneMapped: false }),
    shadeMat: new THREE.MeshBasicMaterial({ color: '#0A2A3A', transparent: true, opacity: 0, depthWrite: false }),
  }), []);
  const st = useRef<Seen>({ phase: null, model: null, shown: 0, id: null, next: 0 });
  useEffect(() => () => { for (const v of Object.values(kit)) v.dispose(); st.current.model?.dispose(); pose.cast = null; }, [kit, pose]);

  useFrame((state, delta) => {
    const dt = worldDelta(delta), s = st.current;
    by.step?.(dt);
    const c = pose.cast, cam = state.camera as THREE.PerspectiveCamera, time = worldNow() / 1000;
    if (!line.current || !float.current || !shade.current || !fish.current) return;
    const splash = (big: number) => GameMethods.scatter?.splash(pose.fx, pose.fy, pose.fz, big * 0.6);

    const on = !!c && c.phase !== 'done';
    float.current.visible = line.current.visible = on;
    const at = pose.from;
    if (on && at) {
      cam.updateMatrixWorld();
      by.tip(cam, _a);
      const sway = c.phase === 'fight' ? Math.sin(c.sway) * Math.min(2.6, c.dist * 0.22) : 0;
      const x = at.x + at.dx * c.dist - at.dz * sway, z = at.z + at.dz * c.dist + at.dx * sway;
      const face = Math.max(SEA_LEVEL - 0.4, seaFaceAt(x, z));
      if (c.phase !== s.phase) {
        if (c.phase === 'wait' && s.phase === 'out') splash(0.6);
        if (c.phase === 'bite') splash(1.1);
        if (c.phase === 'land') splash(1.9);
        s.phase = c.phase;
      }
      let y = face + 0.02;
      if (c.phase === 'out') {
        const k = Math.min(1, c.t / c.eta);
        _b.set(x, y, z);
        _p.copy(_a).lerp(_b, k);
        _p.y += Math.sin(k * Math.PI) * (1.2 + c.dist * 0.12);
        pose.fx = _p.x; pose.fy = _p.y; pose.fz = _p.z;
      } else {
        if (c.phase === 'wait') y -= 0.13 * c.dip;
        if (c.phase === 'bite') y -= 0.34 + 0.08 * Math.sin(c.t * 24);
        if (c.phase === 'fight') {
          y -= c.running ? 0.3 : 0.1;
          s.next -= dt;
          if (c.running && s.next <= 0 && !c.prey.flotsam) { s.next = 0.42; splash(0.8 + 0.5 * (c.prey.fish?.pull ?? 0)); }
        }
        pose.fx = x; pose.fy = y; pose.fz = z;
      }
      const landing = c.phase === 'land' && !c.prey.monster; // the Tidewyrm never comes to the hand
      float.current.visible = !landing;
      float.current.position.set(pose.fx, pose.fy, pose.fz);
      const far = float.current.position.distanceTo(cam.position);
      float.current.scale.setScalar(Math.max(1.15, far * 0.17));
      _e.set(Math.sin(time * 2.1) * 0.12 + (c.phase === 'fight' ? 0.7 : 0), 0, Math.cos(time * 1.7) * 0.12);
      float.current.quaternion.setFromEuler(_e);

      _b.set(pose.fx, pose.fy + 0.3 * float.current.scale.y, pose.fz);
      if (landing) _b.copy(s.fishAt ?? _b);
      const slack = c.phase === 'fight' ? 0.5 * (1 - Math.min(1, c.tension * 2 + (c.running ? 0.6 : 0))) : c.phase === 'out' ? 0.4 : 1;
      const sag = Math.min(3.2, _a.distanceTo(_b) * 0.13) * slack;
      const strain = c.phase === 'fight' ? Math.min(1, c.tension) : 0;
      _p.copy(_a);
      for (let i = 0; i < LINKS; i++) {
        const u = (i + 1) / LINKS;
        _n.copy(_a).lerp(_b, u);
        _n.y = Math.max(Math.min(_n.y, SEA_LEVEL + 0.25), _n.y - Math.sin(u * Math.PI) * sag); // it lies on the water, never under it
        if (strain > 0.4) _n.x += Math.sin(time * 90 + i) * 0.012 * strain;
        const seg = _n.distanceTo(_p) || 1e-3;
        _q.setFromUnitVectors(_z, _d.copy(_n).sub(_p).divideScalar(seg));
        const w = Math.max(0.006, _p.distanceTo(cam.position) * 0.0026);
        _p.add(_n).multiplyScalar(0.5);
        line.current.setMatrixAt(i, _m.compose(_p, _q, _s.set(w, w, seg * 1.03)));
        line.current.setColorAt(i, _c.set('#F4F1E6').lerp(TAUT, strain));
        _p.copy(_n);
      }
      line.current.instanceMatrix.needsUpdate = true;
      if (line.current.instanceColor) line.current.instanceColor.needsUpdate = true;
    } else s.phase = null;

    // The shadow under the float: it circles in as the bite comes near.
    const stalking = on && (c.phase === 'wait' || c.phase === 'bite' || (c.phase === 'fight' && !c.prey.monster)) && !c.prey.flotsam;
    shade.current.visible = stalking;
    if (stalking) {
      const near = c.phase === 'wait' ? smooth((c.t - (c.biteAt - 3)) / 3) : 1;
      const long = 0.35 + Math.min(1300, c.prey.cm ?? 30) / 90, r = c.phase === 'wait' ? 0.5 + 2.4 * (1 - near) : 0.1, a = time * 1.5;
      shade.current.position.set(pose.fx + Math.cos(a) * r, pose.fy + 0.05 + (c.phase === 'wait' ? 0 : 0.2), pose.fz + Math.sin(a) * r);
      shade.current.rotation.y = -a - (c.phase === 'fight' ? c.sway : 0);
      shade.current.scale.set(0.16 * long + 0.1, 1, long * 0.6);
      kit.shadeMat.opacity = 0.42 * near;
    }

    // The catch: out of the water in an arc, then turning in the air before the player while the card is read.
    const card = by.card();
    const prey = c?.phase === 'land' && !c.prey.monster ? c.prey : null;
    const id = prey?.id ?? (card && card.id !== 'tidewyrm' && s.shown < SHOWN_S ? card.id : null);
    fish.current.visible = !!id;
    if (!id) { s.shown = card ? s.shown : 0; return; }
    if (id !== s.id || !s.model) {
      s.model?.dispose();
      s.id = id;
      const kind = FISH_BY_ID[id];
      s.model = kind ? fishGeometry(kind.body) : flotsamGeometry(id);
      fish.current.geometry = s.model;
      kit.fishMat.emissive.set(kind?.body.glow ? kind.body.mark : '#000000');
      kit.fishMat.emissiveIntensity = (kind?.body.glow ?? 0) * 0.28;
    }
    cam.updateMatrixWorld();
    by.holds(cam, _b, _q);
    const cm = prey?.cm ?? card?.cm ?? 0;
    const size = cm ? 0.6 + 0.6 * Math.min(1, cm / 130) : 0.7;
    if (prey && c) {
      s.shown = 0;
      const u = smooth(c.t / 0.85);
      _p.set(pose.fx, pose.fy, pose.fz).lerp(_b, u);
      _p.y += Math.sin(u * Math.PI) * (1 + c.dist * 0.4 + 1.1);
      fish.current.quaternion.setFromEuler(_e.set(c.t * 9, time * 3, 0));
      fish.current.scale.setScalar(size * (1.5 - 0.5 * u));
    } else {
      s.shown += dt;
      _p.copy(_b);
      const out = smooth((SHOWN_S - s.shown) / 0.3);
      _q2.setFromEuler(_e.set(0.12, Math.PI / 2 + Math.sin(s.shown * 1.7) * 0.75, 0));
      fish.current.quaternion.copy(_q).multiply(_q2);
      fish.current.scale.setScalar(Math.max(0.01, size * out * (1 + 0.25 * Math.exp(-s.shown * 7) * Math.sin(s.shown * 26))));
    }
    fish.current.position.copy(_p);
    s.fishAt = fish.current.position;
    if (s.model.userData.sway) wriggle(s.model, time * (prey ? 26 : 9), prey ? 0.2 : 0.09);
  });

  return (
    <>
      <instancedMesh ref={line} args={[undefined, kit.lineMat, LINKS]} visible={false} frustumCulled={false}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
      <mesh ref={float} geometry={kit.float} material={kit.floatMat} visible={false} />
      <mesh ref={shade} geometry={kit.disc} material={kit.shadeMat} visible={false} renderOrder={3} />
      <mesh ref={fish} material={kit.fishMat} visible={false} frustumCulled={false} />
    </>
  );
}

const held = { pitch: 0, bend: 0 };
/** How a rod with the line `c` on it is held, radians up from level, and how far it bends: drawn back and flicked forward as the float leaves; then up,
 *  and down toward the water as the fish pulls. */
export function rodHeld(c: Readonly<Cast> | null, time: number): Readonly<typeof held> {
  let pitch = 0.62, bend = 0.05;
  if (c?.phase === 'out') { const k = Math.min(1, c.t / Math.min(0.42, c.eta)); pitch = k < 0.35 ? 0.62 + 0.75 * smooth(k / 0.35) : 1.37 - 1.05 * smooth((k - 0.35) / 0.4); bend = k < 0.5 ? -0.18 : 0.1; }
  if (c?.phase === 'wait') { pitch = 0.5 + 0.02 * Math.sin(time * 1.4); bend = 0.05 + 0.1 * c.dip; }
  if (c?.phase === 'bite') { pitch = 0.42; bend = 0.26 + 0.05 * Math.sin(c.t * 26); }
  if (c?.phase === 'fight') { pitch = 0.72 + 0.16 * Math.sin(time * 3) * (c.running ? 0.3 : 1); bend = 0.3 + 0.42 * Math.min(1, c.tension) + (c.running ? 0.14 : 0); }
  if (c?.phase === 'land') { pitch = 1.15; bend = 0.1; }
  held.pitch = pitch; held.bend = bend;
  return held;
}
/** How fast the reel turns, radians a second. */
export const reelTurns = (c: Readonly<Cast> | null) => (c?.phase !== 'fight' ? 0 : c.running ? -7 : 9);

export function FishingView() {
  const rod = useRef<THREE.InstancedMesh>(null), reel = useRef<THREE.Group>(null), root = useRef<THREE.Group>(null);
  const mats = useMemo(() => {
    const toon = (color: string) => installValueFloor(new THREE.MeshToonMaterial({ color, gradientMap: getToonGradient() }), 0.6);
    return { cane: installValueFloor(new THREE.MeshToonMaterial({ gradientMap: getToonGradient() }), 0.6), reel: toon('#D9A441') };
  }, []);
  const anchors = useMemo(() => ({ right: new THREE.Vector3(), left: new THREE.Vector3() }), []);
  const st = useRef({ turn: 0 });
  useEffect(() => () => { mats.cane.dispose(); mats.reel.dispose(); fishPose.rod = 0; }, [mats]);

  useFrame((state, delta) => {
    if (!root.current || !rod.current || !reel.current) return;
    const dt = worldDelta(delta), c = fishPose.cast;
    fishPose.rod = c ? Math.min(1, fishPose.rod + dt / 0.16) : Math.max(0, fishPose.rod - dt / 0.22);
    root.current.visible = fishPose.rod > 0;
    if (!root.current.visible) return;
    const { pitch, bend } = rodHeld(c, worldNow() / 1000);
    st.current.turn += dt * reelTurns(c);
    const e = 1 - Math.exp(-dt * (c?.phase === 'out' ? 34 : 9));
    fishPose.swing += (pitch - fishPose.swing) * e;
    fishPose.bend += (bend - fishPose.bend) * e;
    handAnchors(state.size.width / Math.max(1, state.size.height), VIEWMODEL.fov, anchors);
    const side = c?.phase === 'fight' ? Math.sin(c.sway) * 0.16 : 0;
    const rise = Math.sin(fishPose.swing), ahead = Math.cos(fishPose.swing);
    _a.set(anchors.right.x - 0.02, anchors.right.y + 0.03 - 0.3 * (1 - fishPose.rod), anchors.right.z + 0.02);
    const at = (u: number, out: THREE.Vector3) => out.set(
      _a.x + (-0.2 + side) * u * ROD_M * 0.6,
      _a.y + rise * u * ROD_M * 0.72 - fishPose.bend * u * u * ROD_M * 0.75,
      _a.z - ahead * u * ROD_M - Math.max(0, fishPose.bend) * u * u * 0.25,
    );
    at(-0.16, _p);
    for (let i = 0; i < ROD; i++) {
      at(-0.16 + (1.16 * (i + 1)) / ROD, _n);
      const seg = _n.distanceTo(_p) || 1e-3, w = 0.034 * (1 - i / ROD) + 0.007;
      _q.setFromUnitVectors(_y, _d.copy(_n).sub(_p).divideScalar(seg));
      _b.copy(_p).add(_n).multiplyScalar(0.5);
      rod.current.setMatrixAt(i, _m.compose(_b, _q, _s.set(w, seg * 1.06, w)));
      rod.current.setColorAt(i, _c.set(CANE(i)));
      if (i === 2) { reel.current.position.copy(_b).addScaledVector(_y, -0.045); reel.current.quaternion.copy(_q); reel.current.rotateX(st.current.turn); }
      _p.copy(_n);
    }
    rod.current.instanceMatrix.needsUpdate = true;
    if (rod.current.instanceColor) rod.current.instanceColor.needsUpdate = true;
    fishPose.tip.x = _n.x; fishPose.tip.y = _n.y; fishPose.tip.z = _n.z;
  });

  return (
    <group ref={root} visible={false}>
      <instancedMesh ref={rod} args={[undefined, mats.cane, ROD]} frustumCulled={false}><cylinderGeometry args={[0.5, 0.5, 1, 8]} /></instancedMesh>
      <group ref={reel}>
        <mesh material={mats.reel} rotation={[0, 0, Math.PI / 2]} frustumCulled={false}><cylinderGeometry args={[0.036, 0.036, 0.05, 12]} /></mesh>
        <mesh material={mats.reel} position={[0.04, 0.03, 0]} frustumCulled={false}><boxGeometry args={[0.035, 0.012, 0.012]} /></mesh>
      </group>
    </group>
  );
}
