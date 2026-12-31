// ArmsVfx.tsx — everything a swing leaves in the world, drawn: the frost and the ice it holds monsters in, the shards,
// a thrown axe, a wave of light, cracked ground, bolts. A lazy chunk (ArmsSlot.tsx). It also steps arms/armsWorld.ts, so
// a flight and its picture are one thing on one clock.
//
// Every mesh is made once at mount and shown when needed: a material made mid-fight compiles mid-fight. Light is additive
// vertex colour, black being nothing, so one basic material reads the same on both renderers.
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Element } from '../store/gameState.ts';
import type { Point, Triple } from '../types/place.ts';
import { mobsQuery } from '../ecs/world.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { playerPoint } from '../game/playerPoint.ts';
import { isFrozen } from '../game/frost.ts';
import { bodySizeOf } from '../game/mobSlide.ts';
import { weaponByName } from '../game/weapons.ts';
import { BASE_CAPSULE } from '../game/beasts.ts';
import { heldBlade } from '../render/heldItems.js';
import { t } from '../i18n/i18n.ts';
import { CRACK_MS, freezeSea, ICE_TOP, resetIce, slabs, stepIce } from './iceWalk.ts';
import { EVENTS, on } from '../game/eventBus.ts';
import { useRapier } from '@react-three/rapier';
import { inCompany, players } from '../net/players.ts';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { flights, pictures, stepArms, resetArms } from './armsWorld.ts';
import { FROST_FILL_S } from './strike.ts';
import { resetBeastPower, startBeastPower, stepBeastPower } from './beastPower.ts';
import { GameMethods } from '../GameMethods.ts';
import { resetCataclysms, sky, stepCataclysms } from './cataclysm.ts';
import { giveVerbs } from './verbGifts.ts';
import { blades, resetRelics, startRelics, stepRelics, theirBlades } from './relicPowers.ts';
import { padHeld } from '../input/pad.ts';
import { isTouchDevice } from '../input/touchDevice.ts';
import { skyLight } from '../render/skyLight.ts';

/** Since when each has been held in ice. */
const frozen = new WeakMap<object, { until: number; at: number }>();

const SHARDS = 220;
const ROCKS = 90;
const ICE = 48;
/** The Ghost Blades at their best tier are 4, and the Rift's boon three times over is 6 more: as many for a player and four friends. */
const BLADES = 50;

/** Light: vertex colours added to what is behind. `gain` over 1 is what the bloom picks up. */
const light = (color: string, gain = 1.6) => new THREE.MeshBasicMaterial({
  vertexColors: true, color: new THREE.Color(color).multiplyScalar(gain), transparent: true, opacity: 1, depthWrite: false,
  side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
});

/** A strip between two curves: `at(u, v)` gives a point, `lit(u, v)` its brightness. */
type Spot = (u: number, v: number) => Triple;
function strip(n: number, rows: readonly number[], at: Spot, lit: (u: number, v: number) => number) {
  const pos: number[] = [], col: number[] = [], index: number[] = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j < rows.length; j++) {
    const u = i / n, v = rows[j];
    pos.push(...at(u, v));
    const l = lit(u, v);
    col.push(l, l, l);
    if (i < n && j < rows.length - 1) {
      const a = i * rows.length + j, b = a + rows.length;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  return g;
}
const TAU = Math.PI * 2;
const onGround = (r: number): Spot => (u, v) => [Math.cos(u * TAU) * (r + v), 0, Math.sin(u * TAU) * (r + v)];

/** A low wall of cold standing round it. */
const wallGeometry = () => strip(72, [0, 0.4, 1], (u, v) => [Math.cos(u * TAU), v, Math.sin(u * TAU)], (u, v) => (1 - v) ** 2 * (0.7 + 0.3 * Math.sin(u * TAU * 23)));
/** Across a blade's light, from behind its edge (0) to the edge: bright lines with dark ones between, as fight/effects.ts leaves them, and nothing at the rim. */
const BRUSH: ReadonlyMap<number, number> = new Map([[-0.9, 0], [-0.66, 0.1], [-0.55, 0.03], [-0.42, 0.24], [-0.33, 0.06], [-0.22, 0.46], [-0.14, 0.14], [-0.055, 0.9], [-0.015, 2.1], [0.02, 0]]);
const brush = (v: number) => [...BRUSH].find(([k]) => Math.abs(k - v) < 1e-4)?.[1] ?? 0;
/** A ring on the ground, dying away toward the middle. */
const ringGeometry = (depth: number) => strip(72, [...BRUSH.keys()].map((v) => v * depth), onGround(1), (u, v) => brush(v / depth) * (0.8 + 0.2 * Math.sin(u * TAU * 7 + v * 30)) * 0.7);
/** A blade's whole circle, brightest where it is now. */
const whirlGeometry = () => strip(72, [...BRUSH.keys()], onGround(1), (u, v) => u ** (2.2 - v) * brush(v) * 0.7);
/** A crescent opening along +Z: the wave. */
const crescentGeometry = () => strip(48, [...BRUSH.keys()], (u, v) => {
  const a = (u - 0.5) * 2.7;
  const w = v * Math.max(0, Math.cos(a * 1.1)) ** 1.2;
  return [Math.sin(a) * (1 + w), 0, Math.cos(a) * (1 + w) - 0.7];
}, (u, v) => brush(v) * Math.sin(u * Math.PI) ** (0.7 - v));
/** A lance of light along +Z, 1 long, two planes crossed. */
function lanceGeometry() {
  const g = new THREE.BufferGeometry();
  const pos: number[] = [], col: number[] = [], index: number[] = [];
  for (const [ax, ay] of [[1, 0], [0, 1]]) {
    const o = pos.length / 3;
    for (const [z, w, l] of [[0, 0.02, 0], [0.55, 0.1, 0.5], [0.9, 0.12, 1.3], [1, 0.005, 1.6]]) {
      pos.push(-ax * w, -ay * w, z, 0, 0, z, ax * w, ay * w, z);
      col.push(0, 0, 0, l, l, l, 0, 0, 0);
    }
    for (let i = 0; i < 3; i++) for (const k of [0, 1]) { const a = o + i * 3 + k; index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  return g;
}
/** Crystals of clear ice, each `[x, z, tall, wide, lean]`, leaning the way out of (0, 0). A facet is pale at its edges and deep in its middle, as ice
 *  is that light goes round in; the colours carry that, so one plain lit material does for both renderers. */
function crystals(list: readonly (readonly [x: number, z: number, tall: number, wide: number, lean: number])[]) {
  const pos: number[] = [], col: number[] = [];
  const m = new THREE.Matrix4(), p = new THREE.Vector3();
  list.forEach(([x, z, tall, wide, lean], k) => {
    const way = Math.atan2(x, z), sides = 6, spin = k * 1.9;
    m.makeTranslation(x, 0, z).multiply(new THREE.Matrix4().makeRotationY(way)).multiply(new THREE.Matrix4().makeRotationX(lean)).multiply(new THREE.Matrix4().makeRotationY(spin));
    const at = (a: number, r: number, y: number): Triple => [Math.sin(a) * r, y, Math.cos(a) * r];
    const facet = (corners: Triple[], deep: number) => {
      const mean = (c: 0 | 1 | 2) => corners.reduce((t, q) => t + q[c], 0) / corners.length, mid: Triple = [mean(0), mean(1), mean(2)];
      corners.forEach((q, n) => {
        const next = corners[(n + 1) % corners.length];
        for (const [v, edge] of [[q, 1], [next, 1], [mid, 0]] as const) {
          pos.push(...p.set(...v).applyMatrix4(m).toArray());
          const up = Math.min(1, v[1] / tall), pale = edge ? 0.62 + 0.38 * up : 0;
          col.push(0.1 + 0.85 * pale + deep * 0.5, 0.36 + 0.6 * pale + deep, 0.62 + 0.38 * pale + deep);
        }
      });
    };
    const tip: Triple = [wide * 0.12 * Math.sin(k), tall, wide * 0.12 * Math.cos(k * 2)];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * TAU, b = ((i + 1) / sides) * TAU, neck = (n: number) => tall * (0.7 + 0.08 * Math.sin(n * 2.4 + k));
      const deep = 0.09 * Math.sin(i * 2.6 + k * 1.3);
      facet([at(a, wide * 0.82, -0.1), at(b, wide * 0.82, -0.1), at(b, wide, neck((i + 1) % sides)), at(a, wide, neck(i))], deep);
      facet([at(a, wide, neck(i)), at(b, wide, neck((i + 1) % sides)), tip], deep + 0.05);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
/** What grows round a body that is held: a crown of crystals out of the ground at its feet, tallest behind it, and it stands in them to the chest. */
const iceGeometry = () => crystals(Array.from({ length: 17 }, (_, i) => {
  const near = i < 8, a = near ? (i / 8) * TAU + 0.2 : ((i - 8) / 9) * TAU, r = near ? 0.34 + 0.05 * Math.sin(i * 5) : 0.58 + 0.08 * Math.sin(i * 3.1), back = 0.5 - 0.5 * Math.cos(a);
  const tall = near ? 0.36 + 0.36 * back + 0.09 * Math.sin(i * 7.7) : 0.2 + 0.2 * back + 0.08 * Math.sin(i * 4.3);
  return [Math.sin(a) * r, Math.cos(a) * r, tall, near ? 0.15 : 0.1, near ? 0.16 : 0.5] as const;
}));

/** A slab of sea ice, its face at y 0: six uneven sides, its rim bitten a little lower. */
function slabGeometry() {
  const g = new THREE.CylinderGeometry(1, 0.8, 1.1, 6, 1).toNonIndexed();
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i)), n = 1 + 0.05 * Math.sin(a * 3.1 + 0.7);
    const rim = Math.hypot(p.getX(i), p.getZ(i)) > 0.5;
    p.setXYZ(i, p.getX(i) * n, p.getY(i) - 0.55 - (rim && p.getY(i) > 0 ? 0.03 : 0), p.getZ(i) * n);
  }
  g.computeVertexNormals();
  return g;
}

/** A sword of light, its point along +Y: white down the middle, blue at its edges, two planes crossed. */
function ghostBlade() {
  const pos: number[] = [], col: number[] = [], index: number[] = [];
  // Along the blade: where, how wide, how bright. The last is its point; the bar low down is its guard.
  const rows = [[-0.62, 0.03, 0.2], [-0.42, 0.03, 0.7], [-0.4, 0.17, 0.9], [-0.34, 0.17, 0.9], [-0.32, 0.075, 1.2], [0.35, 0.065, 1.5], [0.62, 0.002, 1.8]];
  for (const [ax, az] of [[1, 0], [0, 1]]) {
    const o = pos.length / 3;
    for (const [y, w, l] of rows) { pos.push(-ax * w, y, -az * w, 0, y, 0, ax * w, y, az * w); col.push(0.02, 0.2 * l, 0.6 * l, 0.6 * l, l, 1.1 * l, 0.02, 0.2 * l, 0.6 * l); }
    for (let i = 0; i < rows.length - 1; i++) for (const k of [0, 1]) { const a = o + i * 3 + k; index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  return g;
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

/** Everything, made once: `kinds` holds the pooled meshes of each picture, the rest are instanced. */
function build() {
  const root = new THREE.Group();
  root.name = 'arms-vfx';
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.MeshBasicMaterial, n: number) => Array.from({ length: n }, () => {
    const m = new THREE.Mesh(geometry, material.clone());
    m.visible = false;
    m.frustumCulled = false;
    m.renderOrder = 5;
    root.add(m);
    return m;
  });
  const ring = ringGeometry(0.34), thin = ringGeometry(0.16), wall = wallGeometry(), whirl = whirlGeometry();
  const white = light('#ffffff');
  const kinds = {
    flash: mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), 3),
    nova: mesh(ring, light('#8FE6FF', 2.2), 2), cold: mesh(wall, light('#8FE6FF', 1.3), 2),
    quake: mesh(thin, white, 3), whirl: mesh(whirl, white, 2), gust: mesh(thin, white, 2),
    thrust: mesh(lanceGeometry(), white, 3), wave: mesh(crescentGeometry(), light('#FFD9A0', 2.4), 3),
  };
  const instanced = (geometry: THREE.BufferGeometry, material: THREE.Material, n: number) => {
    const m = new THREE.InstancedMesh(geometry, material, n);
    m.count = 0;
    m.frustumCulled = false;
    root.add(m);
    return m;
  };
  const iceMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#1C6FA0', emissiveIntensity: 0.35, roughness: 0.08, metalness: 0.1, envMap: skyLight(), transparent: true, opacity: 0.86 });
  const ice = instanced(iceGeometry(), iceMaterial, ICE);
  const shards = instanced(crystals([[0, 0, 2, 0.8, 0]]).translate(0, -1, 0), new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#1C6FA0', emissiveIntensity: 0.4, roughness: 0.08, metalness: 0.1, envMap: skyLight() }), SHARDS);
  const rocks = instanced(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: '#8a7350', roughness: 0.95, flatShading: true }), ROCKS);
  const axes = Array.from({ length: 4 }, () => {
    const g = new THREE.Group();
    const model = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    const trail = new THREE.Mesh(whirl, light('#EAF4FF', 1.2));
    trail.scale.setScalar(0.68);
    model.rotation.x = Math.PI / 2;
    g.add(model, trail);
    g.visible = false;
    Object.assign(g.userData, { model, trail, weapon: null });
    root.add(g);
    return g;
  });
  const floe = instanced(slabGeometry(), new THREE.MeshStandardMaterial({ color: '#D6F4FF', emissive: '#3FA9D8', emissiveIntensity: 0.22, roughness: 0.22, flatShading: true }), 260);
  floe.receiveShadow = true;
  const ghosts = instanced(ghostBlade(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.92, toneMapped: false }), BLADES);
  return { root, kinds, ice, shards, rocks, axes, ghosts, floe, ...skyPieces(root) };
}

/** A burning rock, a thundercloud and a hole in the world, one of each, hidden until a spell calls it (cataclysm.ts). */
function skyPieces(root: THREE.Group) {
  const add = (o: THREE.Group) => { o.visible = false; o.traverse((m) => { m.frustumCulled = false; }); root.add(o); return o; };
  /** A ball made uneven: each corner in or out by a noise of its place. */
  const lump = (r: number, detail: number, rough: number, squash = 1) => {
    const g = new THREE.IcosahedronGeometry(r, detail);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r;
      const n = 1 + rough * (Math.sin(x * 5.1 + y * 3.7) + Math.sin(z * 6.3 - y * 4.9 + x * 2.2) + 0.6 * Math.sin(x * 11 + z * 9));
      p.setXYZ(i, p.getX(i) * n, p.getY(i) * n * squash, p.getZ(i) * n);
    }
    g.computeVertexNormals();
    return g;
  };
  const glow = (color: string, gain: number, opacity: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(gain), transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide });
  // The rock flies along +Y of its group, its fire streaming behind.
  const meteor = new THREE.Group();
  meteor.add(new THREE.Mesh(lump(1.5, 2, 0.09), new THREE.MeshStandardMaterial({ color: '#3A2118', emissive: '#FF4A08', emissiveIntensity: 0.32, roughness: 1, flatShading: true })));
  for (const [w, l, o, c] of [[1.75, 7, 0.55, '#FF9A30'], [2.3, 11, 0.3, '#FF5A14']] as const) {
    const tail = new THREE.Mesh(new THREE.ConeGeometry(w, l, 14, 1, true).rotateX(Math.PI).translate(0, -l / 2, 0), glow(c, 1.6, o));
    meteor.add(tail);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(w, 14, 7, 0, TAU, 0, Math.PI / 2), glow(c, 1.6, o));
    meteor.add(cap);
  }
  const cloud = new THREE.Group();
  const grey = new THREE.MeshStandardMaterial({ color: '#59607C', emissive: '#1B2240', emissiveIntensity: 0.6, roughness: 1 });
  for (const [x, y, z, r] of [[0, 0, 0, 5.4], [5.2, -0.2, 1.8, 3.9], [-5, 0.1, -1.2, 4.1], [1.6, -0.3, 5, 3.6], [-2, 0.2, -5, 3.7]]) {
    const puff = new THREE.Mesh(lump(r, 4, 0.05, 0.36), grey);
    puff.position.set(x, y, z);
    cloud.add(puff);
  }
  const hole = new THREE.Group();
  hole.add(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: '#05010C' })));
  for (const [r, o] of [[1.12, 0.9], [1.4, 0.35]]) hole.add(new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color('#A95CFF').multiplyScalar(1.7), transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide })));
  return { meteor: add(meteor), cloud: add(cloud), hole: add(hole) };
}

/** The axe's own model on its flight, fetched once. */
function dressAxe(g: THREE.Group, weapon: string | null | undefined) {
  if (g.userData.weapon === weapon) return;
  g.userData.weapon = weapon;
  const url = heldBlade(weapon)?.model;
  if (!url) return;
  import('../render/handModel.jsx').then((kit) => kit.loadHeldModel(url)).then((gltf) => {
    gltf.scene.traverse((o: THREE.Object3D) => { if (o instanceof THREE.Mesh && !/-glow$/.test(o.name)) { g.userData.model.geometry = o.geometry; g.userData.model.material = o.material; } });
  }).catch(() => {});
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _k = new THREE.Vector3();
const wob = (seed: number, i: number, k: number) => { const s = Math.sin(seed * 913.7 + i * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s); };

/** Lumps thrown from a point under gravity, into `mesh` from slot `n`. Returns the next slot. */
function lumps(mesh: THREE.InstancedMesh, n: number, cap: number, p: Point & { seed: number; life: number }, age: number, count: number, { out, up, size, ring = 0, base = 0 }: { out: number; up: number; size: number; ring?: number; base?: number }) {
  const s = age / 1000;
  for (let i = 0; i < count && n < cap; i++) {
    const a = wob(p.seed, i, 1) * TAU;
    const v = out * (0.4 + wob(p.seed, i, 2)), w = up * (0.5 + wob(p.seed, i, 3));
    const r0 = ring * Math.sqrt(wob(p.seed, i, 4));
    const y = base + w * s - 9.5 * s * s;
    const big = size * (0.4 + wob(p.seed, i, 5)) * Math.min(1, 4 * (1 - age / p.life));
    _e.set(a * 3 + s * 9 * (wob(p.seed, i, 6) - 0.5), a + s * 11, a * 2);
    _p.set(p.x + Math.cos(a) * (r0 + v * s), p.y + Math.max(0, y), p.z + Math.sin(a) * (r0 + v * s));
    mesh.setMatrixAt(n++, _m.compose(_p, _q.setFromEuler(_e), _k.set(big * 0.6, big * 1.3, big * 0.6)));
  }
  return n;
}

export function ArmsVfx() {
  const kit = useMemo(build, []);
  const physics = useRapier();
  useEffect(() => {
    const off = on(EVENTS.frostNova, (x, z, r) => freezeSea(x, z, Math.min(r, 14)));
    return () => { off(); resetIce(physics); };
  }, [physics]);
  // A beast form's power, and what it is called the first two times each form is worn. The first fight has its own line up, and there it is not said:
  // it would be told when the fight is over and the claws are gone.
  useEffect(() => {
    GameMethods.beastPower = startBeastPower;
    const told: Partial<Record<Element, number>> = {};
    const stopRelics = startRelics();
    const stopGifts = giveVerbs();
    const stop = useGameStore.subscribe((s, was) => {
      const f = s.activeBeastForm;
      if (!f || f === was.activeBeastForm || s.coach || (told[f] = (told[f] || 0) + 1) > 2) return;
      s.addNotification?.(t('notice.beastPower', { power: t(`beast.power.${f}`), how: t(isTouchDevice() && !padHeld() ? 'beast.holdTouch' : 'beast.hold') }), 'info');
    });
    return () => { stop(); stopRelics(); stopGifts(); resetRelics(); resetCataclysms(); delete GameMethods.beastPower; resetBeastPower(); };
  }, []);
  useEffect(() => () => {
    resetArms();
    kit.root.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); o.material.dispose(); } });
  }, [kit]);

  const clock = useMemo(() => ({ frost: 0, full: false, told: false, iceSaid: 0 }), []);
  useFrame((state, frameDelta) => {
    const dt = worldDelta(frameDelta);
    const now = worldNow();
    stepArms(dt, playerPoint(state.camera.position), useGameStore.getState().getMobFloor);
    stepBeastPower(dt, state.camera);
    stepRelics(dt);
    stepCataclysms(dt);
    const held = useGameStore.getState();
    const body = held.playerRigidBodyRef?.current?.translation?.();
    const froze = stepIce(physics, body ? { x: body.x, y: body.y - BASE_CAPSULE.halfHeight - BASE_CAPSULE.radius, z: body.z } : null, held.isAlive && !GameMethods.ship?.aboard() && weaponByName(held.equipment?.weapon)?.art === 'freeze',
      inCompany() ? players().filter((p) => !p.self && p.alive && weaponByName(p.weapon)?.art === 'freeze').map((p) => ({ x: p.x, y: p.y - EYE_HEIGHT_M - BASE_CAPSULE.halfHeight - BASE_CAPSULE.radius, z: p.z })) : undefined);
    if (froze && body && now > clock.iceSaid) { clock.iceSaid = now + 900; held.playSpatialSound?.('freeze', [body.x, body.y, body.z], 1.7, 12); }

    const { kinds, floe, ice, shards, rocks, axes, ghosts, meteor, cloud, hole } = kit;
    for (const k in kinds) for (const m of kinds[k as keyof typeof kinds]) m.visible = false;
    const used: Partial<Record<keyof typeof kinds, number>> = {};
    const next = (k: keyof typeof kinds) => { const n = used[k] ?? 0, m = kinds[k][n]; used[k] = n + 1; if (m) m.visible = true; return m; };
    let nShard = 0, nRock = 0;
    for (const p of pictures) {
      const age = now - p.at;
      const u = Math.min(1, age / p.life);
      const ease = 1 - (1 - u) ** 3;
      if (p.kind === 'burst') { nShard = lumps(shards, nShard, SHARDS, p, age, 18, { out: 7, up: 6, size: 0.12, ring: 0.4 }); continue; }
      if (p.kind === 'nova') {
        const m = next('nova'), c = next('cold');
        m?.material.color.set('#8FE6FF').multiplyScalar(2.2);
        for (const o of [m, c]) if (o) { o.position.set(p.x, p.y + 0.15, p.z); o.material.opacity = (1 - u) ** 1.3 * (p.dim ? 0.3 : 1); }
        m?.scale.set(p.r * ease, 1, p.r * ease);
        c?.scale.set(p.r * ease, 1.1 * (1 - u) + 0.15, p.r * ease);
        nShard = lumps(shards, nShard, SHARDS, { ...p, seed: 0.37 }, age, 60, { out: p.r * 0.9, up: 3.4, size: 0.12, ring: 1 });
        continue;
      }
      const m = next(p.kind);
      if (!m) continue;
      m.material.color.set(p.color).multiplyScalar(1.8);
      m.position.set(p.x, p.y, p.z);
      m.material.opacity = 1 - u * u;
      m.rotation.set(0, 0, 0);
      if (p.kind === 'quake') {
        m.position.y += 0.12;
        m.scale.set(p.r * ease, 1, p.r * ease);
        if (p.bare) m.visible = false;
        nRock = lumps(rocks, nRock, ROCKS, p, age, 26, { out: 2.4, up: 5.5, size: p.bare ? 0.1 : 0.15, ring: p.r * 0.8 });
      } else if (p.kind === 'flash') {
        m.scale.setScalar(p.r * (0.25 + 0.75 * ease));
        m.material.opacity = p.dim ? 0 : 0.6 * (1 - u) ** 1.6;
      } else if (p.kind === 'whirl') {
        m.scale.set(p.r, 1, p.r);
        m.rotation.y = -ease * TAU * 1.15;
      } else if (p.kind === 'gust') {
        m.position.x += p.dx * p.r * 0.5 * ease;
        m.position.z += p.dz * p.r * 0.5 * ease;
        m.scale.set(p.r * 0.5 * ease, 1, p.r * 0.5 * ease);
      } else if (p.kind === 'thrust') {
        m.rotation.y = Math.atan2(p.dx, p.dz);
        const out = Math.min(1, u * 2.4);
        m.scale.set(1 + u, 1 + u, p.r * out);
      }
    }

    // What is called down (arms/cataclysm.ts): the last of each kind is the one drawn.
    meteor.visible = cloud.visible = hole.visible = false;
    for (const c of sky) {
      if (c.kind === 'burning') {
        const u = c.u * c.u;
        meteor.visible = true;
        meteor.position.set(c.x + 11 * (1 - u), c.y + 30 * (1 - u), c.z - 8 * (1 - u));
        meteor.quaternion.setFromUnitVectors(_up, _d.set(-11, -30, 8).normalize());
        meteor.children[0].rotation.set(now * 0.006, now * 0.004, 0);
        useGameStore.getState().triggerGPUSparks?.(_a.copy(meteor.position), '#FF9A3A', 16, 'fireball', _b.set(0.4, 0.9, -0.3));
        const m = next('nova');
        if (m) { m.position.set(c.x, c.y + 0.15, c.z); m.scale.set(6.5 * (1.4 - 0.4 * c.u), 1, 6.5 * (1.4 - 0.4 * c.u)); m.material.opacity = 0.25 + 0.5 * c.u; m.material.color.set('#FF6A20').multiplyScalar(1.6); }
      } else if (c.kind === 'conductive') {
        cloud.visible = true;
        cloud.position.set(c.x, c.y + 13.5, c.z);
        cloud.rotation.y = now * 0.0003;
        cloud.scale.setScalar(Math.min(1, c.u * 9, (1 - c.u) * 9));
      } else if (c.kind === 'resonant') {
        hole.visible = true;
        hole.position.set(c.x, c.y + 1.7, c.z);
        hole.scale.setScalar((0.5 + 1.1 * Math.min(1, c.u * 5)) * (1 + Math.sin(now * 0.012) * 0.05) * (c.u > 0.92 ? (1 - c.u) * 12.5 : 1));
      }
    }

    let nAxe = 0;
    for (const f of flights) {
      if (f.theirs !== undefined && !f.shown) continue;
      if (f.kind === 'wave') {
        const m = next('wave');
        if (!m) continue;
        m.position.set(f.x, f.y, f.z);
        m.rotation.set(-0.12, Math.atan2(f.dx, f.dz), 0.34, 'YXZ'); // leaning, or from behind it would be a line
        m.scale.set(f.width * 1.35, 1, f.width * 1.35);
        m.material.opacity = Math.min(1, (f.reach - f.gone) / 4);
      } else if (axes[nAxe]) {
        const g = axes[nAxe++];
        dressAxe(g, f.weapon);
        g.visible = true;
        g.position.set(f.x, f.y, f.z);
        // End over end, leaning a little: it comes home spinning the way it went.
        const k = f.back ? -1 : 1;
        g.quaternion.setFromEuler(_e.set(0, Math.atan2(f.dx * k, f.dz * k), 1.2, 'YXZ')).multiply(_q.setFromAxisAngle(_up, -f.spin));
        g.scale.setScalar(f.giant ? 2.2 : 1.4);
      }
    }
    for (let i = nAxe; i < axes.length; i++) axes[i].visible = false;

    let nIce = 0;
    for (const e of mobsQuery.entities) {
      if (nIce >= ICE || !isFrozen(e, now) || e.dyingUntil) continue;
      const left = (e.frozenUntil ?? 0) - now;
      const [w, h, d] = bodySizeOf(e);
      const wide = Math.max(0.8, (w + d) / 2 + 0.25);
      // It shoots up, a little too far, and settles.
      let since = frozen.get(e);
      if (!since) frozen.set(e, since = { until: 0, at: now });
      if (now > since.until) since.at = now; // it had thawed
      since.until = e.frozenUntil ?? 0;
      const age = (now - since.at) / 1000, grown = Math.min(1, age * 9) * (1 + 0.35 * Math.exp(-age * 9) * Math.sin(Math.min(age, 1) * 26));
      // It cracks loose in its last moments: a shake that says the time is nearly up.
      const shake = left < 900 ? Math.sin(now * 0.07) * 0.05 * (1 - left / 900) : 0;
      _p.set(e.position.x + shake, e.position.y - 0.55, e.position.z);
      ice.setMatrixAt(nIce++, _m.compose(_p, _q.setFromEuler(_e.set(0, (e.id * 1.7) % TAU, 0)), _k.set(wide * 1.25 * (0.6 + 0.4 * grown), Math.max(0.01, h * 1.05 * grown), wide * 1.25 * (0.6 + 0.4 * grown))));
    }
    // The frozen sea: a slab grows as the frost reaches it, shakes at the last and goes under.
    let nFloe = 0;
    for (const b of slabs.values()) {
      if (now < b.at) continue;
      const grown = 0.45 + 0.55 * Math.min(1, (now - b.at) / 200);
      const left = b.until - now;
      const going = left < CRACK_MS ? 1 - left / CRACK_MS : 0;
      _p.set(b.x + Math.sin(now * 0.05 + b.seed * 9) * 0.04 * going, ICE_TOP - 1.1 * going * going - 0.03 * b.seed, b.z);
      floe.setMatrixAt(nFloe++, _m.compose(_p, _q.setFromEuler(_e.set(0, Math.floor(b.seed * 6) * (Math.PI / 3), 0)), _k.set(grown * (0.98 + b.seed * 0.1), 1, grown * (0.98 + b.seed * 0.1))));
    }
    floe.count = nFloe;
    floe.visible = nFloe > 0;
    if (nFloe) floe.instanceMatrix.needsUpdate = true;
    // The Ghost Blades, points leading, each a little trail of light behind it.
    let nBlade = 0;
    for (const list of [blades, theirBlades]) for (const b of list) {
      if (nBlade >= BLADES) break;
      _p.set(b.x, b.y, b.z);
      const near = Math.min(1, Math.max(0, (_p.distanceTo(state.camera.position) - 1.4) / 2.2)); // one that goes by the lens was as wide as the picture
      if (near < 0.05) continue;
      ghosts.setMatrixAt(nBlade++, _m.compose(_p, _q.setFromEuler(_e.set(0, Math.PI / 2 - b.a, Math.PI / 2 - 0.25)), _k.set(1.9, 1.5, 1.9).multiplyScalar(near)));
    }
    ghosts.count = nBlade;
    ghosts.visible = nBlade > 0;
    if (nBlade) ghosts.instanceMatrix.needsUpdate = true;
    ice.count = nIce;
    ice.visible = nIce > 0;
    if (nIce) ice.instanceMatrix.needsUpdate = true;
    for (const [mesh, n] of [[shards, nShard], [rocks, nRock]] as const) {
      mesh.count = n;
      mesh.visible = n > 0;
      if (n) mesh.instanceMatrix.needsUpdate = true;
    }

    // Everfrost gathers cold by itself while it is held, twice a second, and says when it is full.
    clock.frost += dt;
    if (clock.frost < 0.5) return;
    const s = useGameStore.getState();
    if (weaponByName(s.equipment?.weapon)?.art === 'freeze') {
      s.setFrostCharge((s.frostCharge || 0) + clock.frost / FROST_FILL_S);
      const full = useGameStore.getState().frostCharge >= 1;
      if (full && !clock.full) {
        s.playSpatialSound?.('heavyReady', state.camera.position.toArray(), 1, 20);
        if (!clock.told) { clock.told = true; s.addNotification?.(t('notice.frostReady'), 'quest'); }
      }
      clock.full = full;
    }
    clock.frost = 0;
  });

  return <primitive object={kit.root} />;
}
