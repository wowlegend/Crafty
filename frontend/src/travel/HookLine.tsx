// HookLine.tsx: the hook as a player sees it: a rope with fire in its lay from the off hand, a forged claw at its end, a flash where it
// bites, and before a throw a mark on what it would bite. A friend's line is the same one (FriendHook.tsx).
import { castPoint } from '../fight/fightView.ts';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
// oxlint-disable-next-line crafty/never -- handed a ray's number, 0 and up
import { atan, clamp, float, floor, fract, fwidth, hash, mix, positionGeometry, sin, smoothstep, uniform, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { installValueFloor, VIEWMODEL } from '../render/viewmodel.js';
import { travelPose, lineHand, hookCue } from './travel.ts';
import { smooth } from '../utils/maths.ts';

const LINKS = 30;
/** How often the strands go round in one link. */
const LAYS = 5;
const INK = '#1A1410', GOLD = '#FFC46B';
const REACH_S = 0.09, FLASH_S = 0.34;

const paint = (g: THREE.BufferGeometry, hex: string, gain = 1) => {
  const c = new THREE.Color(hex).multiplyScalar(gain), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};

/** A round bar along `path`, `r` thick at each point, painted by how far along it is. */
function bar(path: THREE.Vector3[], r: (k: number) => number, tint: (k: number) => string, sides = 8) {
  const at: number[] = [], dye: number[] = [], index: number[] = [], last = path.length - 1, d = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Color();
  path.forEach((p, i) => {
    d.copy(path[Math.min(last, i + 1)]!).sub(path[Math.max(0, i - 1)]!).normalize();
    u.set(1, 0, 0).addScaledVector(d, -d.x).normalize(); v.crossVectors(d, u); c.set(tint(i / last));
    for (let k = 0; k < sides; k++) { const a = (k / sides) * Math.PI * 2, w = r(i / last); at.push(p.x + (u.x * Math.cos(a) + v.x * Math.sin(a)) * w, p.y + (u.y * Math.cos(a) + v.y * Math.sin(a)) * w, p.z + (u.z * Math.cos(a) + v.z * Math.sin(a)) * w); dye.push(c.r, c.g, c.b); }
  });
  for (let i = 0; i < last; i++) for (let k = 0; k < sides; k++) { const a = i * sides + k, b = i * sides + ((k + 1) % sides); index.push(a, b, a + sides, b, b + sides, a + sides); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(dye, 3)); g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A forged grapnel: three talons bent from one shank, hammered dark and ground bright at the points, which are toward -z; a ring for the rope behind. */
function clawGeometry() {
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const shank = bar([V(0, 0, 0.27), V(0, 0, 0.25), V(0, 0, 0.12), V(0, 0, 0.02), V(0, 0, -0.03)], (k) => (k > 0.9 ? 0.012 : k > 0.6 ? 0.046 : k < 0.05 ? 0.02 : 0.031), () => '#8d857e');
  const wrap = bar([V(0, 0, 0.09), V(0, 0, 0.1), V(0, 0, 0.17), V(0, 0, 0.18)], (k) => (k < 0.05 || k > 0.95 ? 0.03 : 0.041), () => '#b08a55');
  const talon = new THREE.CatmullRomCurve3([V(0, 0.015, 0.03), V(0, 0.1, 0.045), V(0, 0.19, 0), V(0, 0.225, -0.1), V(0, 0.185, -0.205), V(0, 0.1, -0.285)]).getPoints(16);
  const arms = [0, 1, 2].map((i) => bar(talon, (k) => 0.004 + 0.032 * (1 - k ** 2.2) * (1 + 0.35 * Math.exp(-(((k - 0.42) / 0.16) ** 2))), (k) => (k > 0.82 ? '#f4f1ea' : k > 0.4 ? '#a0978f' : '#857c75')).applyMatrix4(new THREE.Matrix4().makeRotationZ((i * Math.PI * 2) / 3)));
  return mergeGeometries([shank, wrap, ...arms])!;
}

/** Rope laid of three strands, with fire running in its lay: brightest by the hand that throws it. A link is a round of it, whose strands go round a whole number of times. */
function ropeMaterial() {
  const m = new MeshStandardNodeMaterial({ roughness: 0.9 });
  const lay = sin(atan(positionGeometry.y, positionGeometry.x).mul(3).add(positionGeometry.z.mul(Math.PI * 2 * LAYS))), seen = clamp(float(1).sub(fwidth(positionGeometry.z.mul(LAYS)).mul(1.6)), 0, 1);
  const groove = smoothstep(-0.35, -0.95, lay).mul(seen).add(float(0.16).mul(float(1).sub(seen)));
  m.colorNode = mix(vec3(0.5, 0.33, 0.17), vec3(0.17, 0.07, 0.02), groove);
  m.emissiveNode = vec3(1, 0.36, 0.07).mul(groove.mul(1.7).add(0.06));
  return m;
}

/** Where it bites: a thin ring of dust going out, and sparks ahead of it. `gone` is how much of it is over. */
function biteMaterial() {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), gone = uniform(1);
  const p = positionGeometry.xy, r = p.length(), a = atan(p.y, p.x), way = floor(a.mul(9 / Math.PI)), far = hash(way.add(40)), off = fract(a.mul(9 / Math.PI)).sub(hash(way.add(9)).mul(0.5).add(0.25)).abs();
  const ring = smoothstep(0.09, 0, r.sub(0.78).abs()).mul(0.4), spark = smoothstep(0.07, 0, off.mul(r)).mul(smoothstep(0.16, 0, r.sub(far.mul(0.5).add(0.45)).abs()));
  m.colorNode = mix(vec3(1, 0.4, 0.12), vec3(1, 0.86, 0.66), spark).mul(ring.add(spark.mul(1.8))).mul(float(1).sub(gone));
  return { material: m, gone, dispose: () => m.dispose() };
}

/** The mark: three curved talons closing on a point, each inked so it reads over snow and night alike. */
function markGeometry() {
  const parts = [paint(new THREE.CircleGeometry(0.17, 4), INK), paint(new THREE.CircleGeometry(0.1, 4).translate(0, 0, 0.001), GOLD)];
  for (let i = 0; i < 3; i++) {
    const at = Math.PI / 2 + (i * Math.PI * 2) / 3, w = 0.62;
    parts.push(paint(new THREE.RingGeometry(0.6, 0.94, 12, 1, at - w - 0.07, 2 * w + 0.14), INK));
    parts.push(paint(new THREE.RingGeometry(0.68, 0.86, 12, 1, at - w, 2 * w).translate(0, 0, 0.001), GOLD));
  }
  return mergeGeometries(parts);
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3();
const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _z = new THREE.Vector3(0, 0, 1), _up = new THREE.Vector3(0, 1, 0);

/** Where the off hand is in the world: the hero's, where their body is drawn; else the hands are drawn by their own lens, so its place is carried across to the world's. */
function handInWorld(camera: THREE.PerspectiveCamera, out: THREE.Vector3) {
  if (castPoint('L', out)) return out;
  const k = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.tan(THREE.MathUtils.degToRad(VIEWMODEL.fov) / 2);
  return out.set(lineHand.x * k, lineHand.y * k, lineHand.z).applyMatrix4(camera.matrixWorld);
}

/** What a line is doing: how much of the way to its hold it has gone, 0 for none, and where that hold is (travel.ts travelPose). */
export type LineOut = Pick<typeof travelPose, 'line' | 'hx' | 'hy' | 'hz'>;

/** The line of `of`, out of the hand that `hand` finds in the world, the claw at its end and the flash as it bites. */
export function Rope({ of, hand }: { of: Readonly<LineOut>; hand: (camera: THREE.PerspectiveCamera, out: THREE.Vector3) => THREE.Vector3 }) {
  const line = useRef<THREE.InstancedMesh>(null), claw = useRef<THREE.Mesh>(null), flash = useRef<THREE.Mesh>(null);
  const kit = useMemo(() => ({
    claw: clawGeometry(), ring: new THREE.PlaneGeometry(2, 2), link: new THREE.CylinderGeometry(0.5, 0.5, 1, 7, 1, true).rotateX(Math.PI / 2),
    ember: new THREE.IcosahedronGeometry(0.05, 1), line: ropeMaterial(),
    clawMat: installValueFloor(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.45, roughness: 0.42 }), 0.3),
    emberMat: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff8a2c').multiplyScalar(2.4), toneMapped: false }),
    bite: biteMaterial(),
  }), []);
  const st = useRef({ bitten: 9, was: 0 });
  useEffect(() => () => { for (const v of Object.values(kit)) v.dispose(); }, [kit]);

  useFrame((state, delta) => {
    const mesh = line.current, s = st.current, cam = state.camera as THREE.PerspectiveCamera;
    if (!mesh || !claw.current || !flash.current) return;
    const dt = worldDelta(delta), time = worldNow() / 1000, out = of.line;
    s.bitten = out >= 1 && s.was < 1 ? 0 : s.bitten + dt;
    s.was = out;

    mesh.visible = claw.current.visible = out > 0;
    if (out > 0) {
      cam.updateMatrixWorld();
      hand(cam, _a);
      _b.set(of.hx, of.hy, of.hz);
      _d.copy(_b).sub(_a);
      const whole = _d.length() || 1;
      _d.divideScalar(whole);
      const len = whole * Math.min(1, out);
      _r.crossVectors(_d, _up).normalize();
      _u.crossVectors(_r, _d);
      // Loose coils while it flies; at the bite it snaps straight and rings.
      const loose = out < 1 ? 0.42 * (1 - out * 0.6) : 0.3 * Math.exp(-s.bitten * 11) * Math.cos(s.bitten * 62);
      const point = (u: number, v: THREE.Vector3) => {
        const amp = loose * Math.sin(Math.PI * Math.min(1, u * 1.02)) * Math.min(1, len / 6), a = u * 15 - time * (out < 1 ? 26 : 0);
        return v.copy(_a).addScaledVector(_d, u * len).addScaledVector(_r, Math.sin(a) * amp).addScaledVector(_u, Math.cos(a) * amp);
      };
      point(0, _p);
      for (let i = 0; i < LINKS; i++) {
        point((i + 1) / LINKS, _n);
        const seg = _n.distanceTo(_p) || 1e-3;
        _q.setFromUnitVectors(_z, _s.copy(_n).sub(_p).divideScalar(seg));
        const far = _p.distanceTo(cam.position), w = Math.max(0.03, far * 0.0034);
        _p.add(_n).multiplyScalar(0.5);
        mesh.setMatrixAt(i, _m.compose(_p, _q, _s.set(w, w, seg * 1.04)));
        _p.copy(_n);
      }
      mesh.instanceMatrix.needsUpdate = true;
      claw.current.position.copy(_a).addScaledVector(_d, len);
      claw.current.quaternion.setFromUnitVectors(_z, _s.copy(_d).negate());
      if (out < 1) claw.current.rotateZ(time * 22);
      // Open as it flies, shut on what it bites.
      const big = 0.62 + len * 0.045, grip = out < 1 ? 1.18 : 0.82 + 0.36 * Math.exp(-s.bitten * 26);
      claw.current.scale.set(big * grip, big * grip, big);
    }

    const ring = flash.current, k = s.bitten / FLASH_S;
    ring.visible = k < 1;
    if (ring.visible) {
      ring.position.set(of.hx || ring.position.x, of.hy || ring.position.y, of.hz || ring.position.z);
      ring.quaternion.copy(cam.quaternion);
      ring.scale.setScalar((0.25 + 1.5 * (1 - (1 - k) * (1 - k))) * (1 + ring.position.distanceTo(cam.position) * 0.03));
      kit.bite.gone.value = k;
    }
  });

  return (
    <>
      <instancedMesh ref={line} args={[kit.link, kit.line, LINKS]} visible={false} frustumCulled={false} />
      <mesh ref={claw} geometry={kit.claw} material={kit.clawMat} visible={false} frustumCulled={false}><mesh geometry={kit.ember} material={kit.emberMat} position-z={-0.09} frustumCulled={false} /></mesh>
      <mesh ref={flash} geometry={kit.ring} material={kit.bite.material} visible={false} frustumCulled={false} />
    </>
  );
}

export function HookLine() {
  const mark = useRef<THREE.Mesh>(null);
  const kit = useMemo(() => ({
    mark: markGeometry(),
    markMat: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }),
  }), []);
  const st = useRef({ show: 0, x: 0, y: 0, z: 0 });
  useEffect(() => () => { for (const v of Object.values(kit)) v.dispose(); lineHand.k = 0; }, [kit]);

  useFrame(({ camera: cam }, delta) => {
    const s = st.current, m = mark.current, dt = worldDelta(delta), time = worldNow() / 1000;
    lineHand.k = travelPose.line > 0 ? Math.min(1, lineHand.k + dt / REACH_S) : Math.max(0, lineHand.k - dt / (REACH_S * 2));
    if (!m) return;
    s.show = Math.max(0, Math.min(1, s.show + (hookCue.on ? dt / 0.14 : -dt / 0.1)));
    m.visible = s.show > 0;
    if (m.visible) {
      // It slides to a new hold rather than jumping there, unless it was out.
      const pull = s.show < 0.3 && hookCue.on ? 1 : 1 - Math.exp(-dt * 18);
      s.x += (hookCue.x - s.x) * pull; s.y += (hookCue.y - s.y) * pull; s.z += (hookCue.z - s.z) * pull;
      m.position.set(s.x, s.y, s.z);
      const e = smooth(s.show);
      m.quaternion.copy(cam.quaternion);
      m.rotateZ((1 - e) * 1.2 + Math.sin(time * 1.6) * 0.06);
      m.scale.setScalar(m.position.distanceTo(cam.position) * 0.034 * (1.7 - 0.7 * e));
      kit.markMat.opacity = e * 0.95;
    }
  });

  return (
    <group name="hook-line">
      <Rope of={travelPose} hand={handInWorld} />
      <mesh ref={mark} geometry={kit.mark} material={kit.markMat} visible={false} frustumCulled={false} renderOrder={20} />
    </group>
  );
}
