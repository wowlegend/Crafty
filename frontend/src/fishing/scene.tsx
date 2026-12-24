// scene.tsx: fishing as a player sees it. FishingAir is in the world: the line, the float on the waves, the shadow that
// comes to it, the splashes, and the fish on its way to the hand. FishingView is the rod, in the hands' own scene.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type RootState } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { GameMethods } from '../GameMethods';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { castPoint, fightLook, grip } from '../fight/fightView.ts';
import { realMaterial } from '../render/realMaterial.ts';
import { handAnchors, installValueFloor, VIEWMODEL } from '../render/viewmodel.js';
import { skyLevel, skyLight } from '../render/skyLight.ts';
import { useWebGPUCanvas } from '../render/webgpuCanvas.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { seaFaceAt } from '../world/seaFace.ts';
import { FISH_BY_ID } from './fish.ts';
import { fishGeometry, fishMaterial, wriggle } from './fishModel.ts';
import { fishPose } from './fishPose.ts';
import type { Phase } from './line.ts';
import { Rod, stepRod } from './rod.ts';
import Serpent, { loadWyrm } from './SerpentView.tsx';

const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
const LINKS = 26, SKY = 0.42; // the sky's share of the light, as on every sculpted body
const TAUT = new THREE.Color('#FF4A1C');
const SHOWN_S = 3.6; // a caught fish turns in front of the player this long

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _d = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _c = new THREE.Color(), _e = new THREE.Euler();
const _z = new THREE.Vector3(0, 0, 1);

/** The rod's tip in the world. In the first-person hands it is drawn by their own lens, so its place is carried across to the world's. */
function tipInWorld(camera: THREE.PerspectiveCamera, out: THREE.Vector3) {
  if (fishPose.tipAt) return out.copy(fishPose.tipAt as THREE.Vector3);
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
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2).fill(0.5), 2)); // no scales on it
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

export function FishingAir() {
  const monster = useGameStore((s) => s.fishMonster);
  const line = useRef<THREE.InstancedMesh>(null), float = useRef<THREE.Mesh>(null), shade = useRef<THREE.Mesh>(null), fish = useRef<THREE.Mesh>(null);
  // WebGPU lights everything by the sky; elsewhere brass has nothing to mirror unless it is given one (render/skyLight.ts).
  const envMap = useWebGPUCanvas() ? null : skyLight();
  const kit = useMemo(() => ({
    float: floatGeometry(),
    disc: new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2),
    floatMat: realMaterial(null, { vertexColors: true, roughness: 0.3, envMap }),
    fishMat: fishMaterial({ envMap }),
    lineMat: new THREE.MeshBasicMaterial({ toneMapped: false }),
    shadeMat: new THREE.MeshBasicMaterial({ color: '#0A2A3A', transparent: true, opacity: 0, depthWrite: false }),
  }), [envMap]);
  const [held] = useState(() => {
    const worn: THREE.MeshStandardMaterial[] = [];
    return { rod: new Rod((m) => { m.envMap = envMap; worn.push(m); return m; }, 1.8), worn, tip: new THREE.Vector3(), pull: new THREE.Vector3() };
  });
  const glossy = useMemo(() => [...held.worn, kit.floatMat, kit.fishMat], [held, kit]);
  const st = useRef<Seen>({ phase: null, model: null, shown: 0, id: null, next: 0 });
  useEffect(() => () => { held.rod.dispose(); fishPose.tipAt = fishPose.stepAir = null; fishPose.rod = 0; fishPose.shows = false; }, [held]);
  useEffect(() => () => { for (const v of Object.values(kit)) v.dispose(); st.current.model?.dispose(); fishPose.cast = null; }, [kit]);

  // The line starts at the hero's own fist, so while there is one the body says when it has been posed: whichever of the two came first.
  useFrame((state, delta) => { fishPose.stepAir = stepAir; if (!grip.R) stepAir(state, delta); });
  function stepAir(state: RootState, delta: number) {
    const dt = worldDelta(delta), s = st.current;
    GameMethods.fishing?.step(dt);
    const c = fishPose.cast, cam = state.camera as THREE.PerspectiveCamera, time = worldNow() / 1000;
    if (!line.current || !float.current || !shade.current || !fish.current) return;
    // The rod is in the hero's own fist, seen from behind and through their eyes alike, wherever their body is drawn.
    stepRod(dt, time);
    const { rod } = held, fist = fishPose.rod > 0 ? grip.R : null;
    if (fist !== rod.group.parent) { rod.group.removeFromParent(); fist?.add(rod.group); }
    rod.group.visible = !!fist;
    if (envMap) for (const m of glossy) m.envMapIntensity = skyLevel.value * SKY;
    if (fist) {
      rod.bend(fishPose.bend, c ? held.pull.set(fishPose.fx, fishPose.fy, fishPose.fz).sub(rod.group.getWorldPosition(_p)) : null, fishPose.turn);
      fishPose.tipAt = rod.group.localToWorld(held.tip.copy(rod.tip));
    } else fishPose.tipAt = null;
    const splash = (big: number) => GameMethods.scatter?.splash(fishPose.fx, fishPose.fy, fishPose.fz, big * 0.6);

    const on = !!c && c.phase !== 'done';
    float.current.visible = line.current.visible = on;
    const at = fishPose.from;
    if (on && at) {
      cam.updateMatrixWorld();
      tipInWorld(cam, _a);
      const sway = c.phase === 'fight' ? Math.sin(c.sway) * Math.min(2.6, c.dist * 0.22) : 0;
      const x = at.x + at.dx * c.dist - at.dz * sway, z = at.z + at.dz * c.dist + at.dx * sway;
      const face = Math.max(SEA_LEVEL - 0.4, seaFaceAt(x, z));
      if (c.phase !== s.phase) {
        if (c.phase === 'wait' && s.phase === 'out') splash(0.6);
        if (c.phase === 'wait' && c.prey.monster) void loadWyrm().catch(() => {}); // here before it bites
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
        fishPose.fx = _p.x; fishPose.fy = _p.y; fishPose.fz = _p.z;
      } else {
        if (c.phase === 'wait') y -= 0.13 * c.dip;
        if (c.phase === 'bite') y -= 0.34 + 0.08 * Math.sin(c.t * 24);
        if (c.phase === 'fight') {
          y -= c.running ? 0.3 : 0.1;
          s.next -= dt;
          if (c.running && s.next <= 0 && !c.prey.flotsam) { s.next = 0.42; splash(0.8 + 0.5 * (c.prey.fish?.pull ?? 0)); }
        }
        fishPose.fx = x; fishPose.fy = y; fishPose.fz = z;
      }
      const landing = c.phase === 'land' && !c.prey.monster; // the Tidewyrm never comes to the hand
      float.current.visible = !landing;
      float.current.position.set(fishPose.fx, fishPose.fy, fishPose.fz);
      const far = float.current.position.distanceTo(cam.position);
      float.current.scale.setScalar(Math.max(1.15, far * 0.17));
      _e.set(Math.sin(time * 2.1) * 0.12 + (c.phase === 'fight' ? 0.7 : 0), 0, Math.cos(time * 1.7) * 0.12);
      float.current.quaternion.setFromEuler(_e);

      _b.set(fishPose.fx, fishPose.fy + 0.3 * float.current.scale.y, fishPose.fz);
      if (landing) _b.copy(s.fishAt ?? _b);
      const slack = c.phase === 'fight' ? 0.5 * (1 - Math.min(1, c.tension * 2 + (c.running ? 0.6 : 0))) : c.phase === 'out' ? 0.4 : 1;
      const sag = Math.min(3.2, _a.distanceTo(_b) * 0.075) * slack;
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
      shade.current.position.set(fishPose.fx + Math.cos(a) * r, fishPose.fy + 0.05 + (c.phase === 'wait' ? 0 : 0.2), fishPose.fz + Math.sin(a) * r);
      shade.current.rotation.y = -a - (c.phase === 'fight' ? c.sway : 0);
      shade.current.scale.set(0.16 * long + 0.1, 1, long * 0.6);
      kit.shadeMat.opacity = 0.42 * near;
    }

    // The catch: out of the water in an arc, then turning in the air before the player while the card is read.
    const card = useGameStore.getState().fishCard;
    const prey = c?.phase === 'land' && !c.prey.monster ? c.prey : null;
    const id = prey?.id ?? (card && card.id !== 'tidewyrm' && s.shown < SHOWN_S ? card.id : null);
    fish.current.visible = !!id;
    const inHand = !!id && fightLook.out > 0.35 && castPoint('L', _b);
    fishPose.shows = inHand && (!prey || c!.t > 0.3);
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
    const cm = prey?.cm ?? card?.cm ?? 0;
    const size = (cm ? 0.6 + 0.6 * Math.min(1, cm / 130) : 0.7) * (inHand ? 0.85 : 1), hangs = inHand && !!s.model!.userData.sway;
    // Held up by the lip, its side to whoever looks; in the hero's own eyes it turns in the air before them.
    if (inHand) _b.y -= (hangs ? 0.47 : 0.34) * size; else { cam.updateMatrixWorld(); _b.set(0.02, -0.13, -1.25).applyMatrix4(cam.matrixWorld); }
    if (prey && c) {
      s.shown = 0;
      const u = smooth(c.t / 0.85);
      _p.set(fishPose.fx, fishPose.fy, fishPose.fz).lerp(_b, u);
      _p.y += Math.sin(u * Math.PI) * (1 + c.dist * 0.4 + 1.1);
      fish.current.quaternion.setFromEuler(_e.set(c.t * 9, time * 3, 0));
      fish.current.scale.setScalar(size * (1.5 - 0.5 * u));
    } else {
      s.shown += dt;
      _p.copy(_b);
      const out = smooth((SHOWN_S - s.shown) / 0.3);
      _q2.setFromEuler(_e.set(0.12, Math.PI / 2 + Math.sin(s.shown * 1.7) * 0.75, 0));
      if (inHand) fish.current.quaternion.setFromEuler(_e.set(hangs ? Math.PI / 2 : 0, cam.rotation.y + Math.PI / 2 + Math.sin(s.shown * 2.1) * 0.4, 0, 'YXZ'));
      else fish.current.quaternion.copy(cam.quaternion).multiply(_q2);
      _e.order = 'XYZ';
      fish.current.scale.setScalar(Math.max(0.01, size * out * (1 + 0.25 * Math.exp(-s.shown * 7) * Math.sin(s.shown * 26))));
    }
    fish.current.position.copy(_p);
    s.fishAt = fish.current.position;
    if (s.model.userData.sway) wriggle(s.model, time * (prey ? 26 : 9), prey ? 0.2 : 0.09);
  }

  return (
    <group name="fishing-air">
      <instancedMesh ref={line} args={[undefined, kit.lineMat, LINKS]} visible={false} frustumCulled={false}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
      <mesh ref={float} geometry={kit.float} material={kit.floatMat} visible={false} />
      <mesh ref={shade} geometry={kit.disc} material={kit.shadeMat} visible={false} renderOrder={3} />
      <mesh ref={fish} material={kit.fishMat} visible={false} frustumCulled={false} />
      {monster && <Serpent />}
    </group>
  );
}

/** The rod in the first-person hands, while the hero has no body of their own to hold it. */
export function FishingView() {
  const root = useRef<THREE.Group>(null);
  const [rod] = useState(() => new Rod((m) => installValueFloor(m, 0.6), 2));
  const anchors = useMemo(() => ({ right: new THREE.Vector3(), left: new THREE.Vector3() }), []);
  useEffect(() => () => { rod.dispose(); }, [rod]);

  useFrame((state) => {
    const c = fishPose.cast, shows = fishPose.rod > 0 && !fishPose.tipAt;
    rod.group.visible = shows;
    if (!shows || !root.current) return;
    handAnchors(state.size.width / Math.max(1, state.size.height), VIEWMODEL.fov, anchors);
    const side = c?.phase === 'fight' ? Math.sin(c.sway) * 0.16 : 0;
    const { group } = rod;
    group.scale.setScalar(0.6);
    group.position.set(anchors.right.x - 0.02, anchors.right.y + 0.03 - 0.3 * (1 - fishPose.rod), anchors.right.z + 0.02);
    group.quaternion.setFromUnitVectors(_z, _d.set((-0.2 + side) * 0.6, Math.sin(fishPose.swing) * 0.72, -Math.cos(fishPose.swing)).normalize());
    rod.bend(fishPose.bend, null, fishPose.turn);
    _p.copy(rod.tip).multiplyScalar(0.6).applyQuaternion(group.quaternion).add(group.position);
    fishPose.tip.x = _p.x; fishPose.tip.y = _p.y; fishPose.tip.z = _p.z;
    const a = fishPose.turn;
    _p.set(-0.15, -0.09 + 0.03 * Math.cos(a), 0.12 + 0.03 * Math.sin(a)).multiplyScalar(0.6).applyQuaternion(group.quaternion).add(group.position);
    fishPose.crank.x = _p.x; fishPose.crank.y = _p.y; fishPose.crank.z = _p.z;
  });

  return <group ref={root}><primitive object={rod.group} /></group>;
}
