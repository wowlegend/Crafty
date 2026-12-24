// HookLine.tsx: the hook as a player sees it: a glowing line from the off hand, a claw at its end, a flash where it
// bites, and before a throw a mark on what it would bite. A friend's line is the same one (FriendHook.tsx).
import { castPoint } from '../fight/fightView.ts';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { VIEWMODEL } from '../render/viewmodel.js';
import { travelPose, lineHand, hookCue } from './travel.ts';

const LINKS = 30;
const LINE = new THREE.Color('#FFB65C').multiplyScalar(1.25), LINE_FAR = new THREE.Color('#E8742A');
const INK = '#1A1410', GOLD = '#FFC46B';
const REACH_S = 0.09, FLASH_S = 0.34;
const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

const paint = (g: THREE.BufferGeometry, hex: string, gain = 1) => {
  const c = new THREE.Color(hex).multiplyScalar(gain), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};

/** Three iron talons round an ember, the points toward -z. */
export function clawGeometry() {
  const parts = [paint(new THREE.OctahedronGeometry(0.085).toNonIndexed(), '#FF9A3C', 2.2), paint(new THREE.CylinderGeometry(0.035, 0.05, 0.2, 6).rotateX(Math.PI / 2).translate(0, 0, 0.12).toNonIndexed(), '#5A4636')];
  for (let i = 0; i < 3; i++) {
    const turn = new THREE.Matrix4().makeRotationZ((i * Math.PI * 2) / 3);
    const arm = new THREE.BoxGeometry(0.045, 0.2, 0.05).rotateX(0.9).translate(0, 0.12, 0.0);
    const tip = new THREE.ConeGeometry(0.034, 0.24, 4).rotateX(-Math.PI / 2 - 0.42).translate(0, 0.17, -0.17);
    for (const g of [arm, tip]) parts.push(paint(g.toNonIndexed().applyMatrix4(turn), i ? '#4C4038' : '#5E5046'));
  }
  return mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; }));
}

/** The mark: three curved talons closing on a point, each inked so it reads over snow and night alike. */
export function markGeometry() {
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
const _z = new THREE.Vector3(0, 0, 1), _up = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();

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
    claw: clawGeometry(), ring: new THREE.RingGeometry(0.82, 1, 28),
    line: new THREE.MeshBasicMaterial({ toneMapped: false }),
    clawMat: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    ringMat: new THREE.MeshBasicMaterial({ color: '#FFB25A', transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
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
        const far = _p.distanceTo(cam.position), w = Math.max(0.014, far * 0.0032);
        _p.add(_n).multiplyScalar(0.5);
        mesh.setMatrixAt(i, _m.compose(_p, _q, _s.set(w, w, seg * 1.04)));
        mesh.setColorAt(i, _c.copy(LINE).lerp(LINE_FAR, i / LINKS));
        _p.copy(_n);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      claw.current.position.copy(_a).addScaledVector(_d, len);
      claw.current.quaternion.setFromUnitVectors(_z, _s.copy(_d).negate());
      if (out < 1) claw.current.rotateZ(time * 22);
      claw.current.scale.setScalar(0.62 + len * 0.045);
    }

    const ring = flash.current, k = s.bitten / FLASH_S;
    ring.visible = k < 1;
    if (ring.visible) {
      ring.position.set(of.hx || ring.position.x, of.hy || ring.position.y, of.hz || ring.position.z);
      ring.quaternion.copy(cam.quaternion);
      ring.scale.setScalar((0.25 + 1.5 * (1 - (1 - k) * (1 - k))) * (1 + ring.position.distanceTo(cam.position) * 0.03));
      kit.ringMat.opacity = (1 - k) * 0.9;
    }
  });

  return (
    <>
      <instancedMesh ref={line} args={[undefined, kit.line, LINKS]} visible={false} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
      </instancedMesh>
      <mesh ref={claw} geometry={kit.claw} material={kit.clawMat} visible={false} frustumCulled={false} />
      <mesh ref={flash} geometry={kit.ring} material={kit.ringMat} visible={false} frustumCulled={false} />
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
