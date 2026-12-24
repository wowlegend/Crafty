// Gear.tsx: what a lord's natures look like on it, so that a child sees at once what it is and what still protects it: a mirror of turning panes, a face of
// stone, a mantle of fire, a seam it will come apart along, dark lamps on their tethers, eyes in the dark, a stolen spell held up, the light of a
// second life. All of it follows the body (`missionSize`, its `mission...` fields) and is written by hand each frame: nothing here redraws React.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { Mob } from '../../ecs/entity.ts';
import { PooledLight } from '../../render/lightPool.jsx';
import { realDelta, worldDelta, worldNow } from '../../game/worldClock.ts';
import { castOf, LIGHT } from '../../powers/elements.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../../world/homeAnchor.ts';
import { lampsUp, lordsUp, naturesOf, thrown } from './fight.ts';
import { flameSheets, glowOf, haloPicture, mirrorPane, seamLight, tetherLight } from './looks.ts';
import { SIGNS } from './signs.ts';
import type { Nature } from './rules.ts';

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), _white = new THREE.Color('#ffffff');
const ease = (v: number, to: number, k: number) => v + (to - v) * k;

/** What a worn thing is told each frame: the body, its size as drawn, how tall it stands over its foot, how far its sides and its front are from its middle, and the time. */
interface Told { readonly e: Mob; size: number; tall: number; wide: number; front: number; now: number; dt: number; camera: THREE.Camera }
interface Worn { readonly root: THREE.Object3D; step(t: Told): void; dispose(): void }

/** Six panes of mirror that go round it. Cracked, they fall outward and lie there till it has gathered them up. */
function mirror(): Worn {
  const N = 6, { material, cracked } = mirrorPane(), g = new THREE.OctahedronGeometry(1, 0);
  g.scale(0.46, 1, 0.045);
  const mesh = new THREE.InstancedMesh(g, material, N);
  mesh.frustumCulled = false; mesh.renderOrder = 4;
  let open = 0;
  return {
    root: mesh,
    step({ e, tall, wide, now, dt }) {
      open = ease(open, e.missionOpen ? 1 : 0, 1 - Math.exp(-dt * (e.missionOpen ? 7 : 2.4)));
      cracked.value = open;
      for (let i = 0; i < N; i++) {
        const a = now / 1500 + (i / N) * Math.PI * 2, r = wide * (1.05 + 0.9 * open), y = tall * 0.5 * (1 - open) + 0.12 * open + Math.sin(now / 700 + i * 1.9) * 0.12 * (1 - open);
        _q.setFromEuler(_e.set((Math.PI / 2 - 0.1) * open, -a + Math.PI / 2, 0.12 * Math.sin(now / 900 + i) * (1 - open), 'YXZ'));
        const k = tall * (0.31 - 0.04 * open);
        mesh.setMatrixAt(i, _m.compose(_p.set(Math.cos(a * (1 - open * 0.7) + i * open) * r, y, Math.sin(a * (1 - open * 0.7) + i * open) * r), _q, _s.set(k, k, k)));
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { g.dispose(); material.dispose(); mesh.dispose(); },
  };
}

/** Courses of stone held before its face, bowed like a shield. Broken, they drop where they stood. */
function stoneFace(): Worn {
  const spots: { a: number; y: number; w: number; h: number }[] = [];
  [[2, 0.2, 0.26], [3, 0.46, 0.25], [2, 0.72, 0.25], [1, 0.96, 0.2]].forEach(([n, y, h]) => { for (let i = 0; i < n; i++) spots.push({ a: (i - (n - 1) / 2) * 0.5, y, w: 0.47, h }); });
  const g = new THREE.BoxGeometry(1, 1, 1, 2, 2, 1), at = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < at.count; i++) { const x = at.getX(i), y = at.getY(i), z = at.getZ(i); at.setXYZ(i, x * (1 - 0.12 * Math.abs(y)), y * (1 - 0.1 * Math.abs(x)), z + 0.12 * Math.cos(x * 5 + y * 3)); }
  g.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ color: '#b3a68f', roughness: 0.95, metalness: 0, flatShading: true }), mesh = new THREE.InstancedMesh(g, material, spots.length);
  const eyes = glowOf(haloPicture(), SIGNS.stone.colour, 1.6), slits = [0, 1].map(() => new THREE.Mesh(new THREE.PlaneGeometry(1, 1), eyes));
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  const root = new THREE.Group(); root.add(mesh);
  for (const o of slits) { o.renderOrder = 4; root.add(o); }
  let open = 0, at0 = 0;
  return {
    root,
    step({ e, tall, wide, front, now, dt }) {
      if (e.missionOpen && !open) at0 = now;
      open = e.missionOpen ? Math.min(1, (now - at0) / 520) : Math.max(0, open - dt * 1.6);
      const down = open * open, high = Math.max(1.5, tall * 0.95);
      spots.forEach((s, i) => {
        const a = s.a * (1 + 0.25 * down), r = 1.02 + 0.5 * down * ((i * 0.37) % 1), y = ease(s.y * high * 0.86, 0.16, down) + Math.sin(now / 800 + i) * 0.025 * (1 - down);
        _q.setFromEuler(_e.set(down * (0.8 + (i % 3) * 0.5), a, down * ((i % 5) - 2) * 0.35, 'YXZ'));
        mesh.setMatrixAt(i, _m.compose(_p.set(Math.sin(a) * r * wide, y, Math.cos(a) * r * front), _q, _s.set(s.w * wide * 0.98, s.h * high * 0.8, 0.3)));
      });
      mesh.instanceMatrix.needsUpdate = true;
      slits.forEach((o, i) => { const a = i ? 0.27 : -0.27; o.position.set(Math.sin(a) * wide * 1.2, high * 0.63, Math.cos(a) * (front * 1.02 + 0.25)); o.rotation.set(0, a, i ? 0.35 : -0.35); o.scale.set(wide * 0.52, 0.2 * high * 0.55, 1); });
      eyes.opacity = (1 - down) * (0.75 + 0.25 * Math.sin(now / 260));
    },
    dispose() { g.dispose(); material.dispose(); eyes.dispose(); for (const o of slits) o.geometry.dispose(); mesh.dispose(); },
  };
}

/** Sheets of flame off its back and shoulders: higher the more it has been fed, and rime where cold has reached it. */
function mantle(): Worn {
  const N = 9, { material, cold, strong } = flameSheets(), g = new THREE.PlaneGeometry(1, 1);
  g.translate(0, 0.5, 0);
  g.setAttribute('aOwn', new THREE.InstancedBufferAttribute(Float32Array.from({ length: N }, (_, i) => (i * 0.37) % 1), 1));
  const mesh = new THREE.InstancedMesh(g, material, N);
  mesh.frustumCulled = false; mesh.renderOrder = 4;
  let high = 1;
  return {
    root: mesh,
    step({ e, tall, wide, dt, camera }) {
      const fed = Number(e.missionFed) || 0, k = 1 - Math.exp(-dt * 4);
      cold.value = ease(cold.value, e.missionBrittle ? 1 : 0, k); strong.value = 1 + fed * 0.09;
      high = ease(high, 1 + fed * 0.16, k);
      mesh.getWorldPosition(_a);
      const face = Math.atan2(camera.position.x - _a.x, camera.position.z - _a.z) - e.rotation;
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1), a = (u - 0.5) * 3.3 + Math.PI, r = wide * 0.5;
        _q.setFromAxisAngle(UP, face);
        mesh.setMatrixAt(i, _m.compose(_p.set(Math.sin(a) * r, tall * (0.34 + 0.34 * Math.sin(u * Math.PI)), Math.cos(a) * r), _q, _s.set(wide * 0.95, tall * (0.42 + 0.3 * Math.sin(u * Math.PI)) * high, 1)));
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { g.dispose(); material.dispose(); mesh.dispose(); },
  };
}

/** Where it will come apart: a torn disc of light down its middle, till it is as small as it gets. */
function seam(): Worn {
  const material = seamLight(SIGNS.many.colour), mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.renderOrder = 4; mesh.rotation.y = Math.PI / 2;
  return {
    root: mesh,
    step({ e, tall, wide, now }) {
      const left = 2 - (Number(e.missionPart) || 0), beat = 1 + 0.06 * Math.sin(now / 210);
      mesh.visible = left > 0;
      mesh.position.y = tall * 0.5; mesh.scale.set(wide * 2.5 * beat, tall * 1.5 * beat, 1);
    },
    dispose() { mesh.geometry.dispose(); material.dispose(); },
  };
}

/** The blue of its thirst in its chest, and the Hearth's own fire drawn into it while it drinks. */
function gullet(): Worn {
  const N = 18, halo = glowOf(haloPicture(), SIGNS.thirsting.colour, 1.7), heart = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), halo), root = new THREE.Group();
  const sip = glowOf(haloPicture(), '#FF9A3A', 2.4), drops = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), sip, N);
  drops.frustumCulled = false; heart.renderOrder = drops.renderOrder = 5;
  root.add(heart, drops);
  let drinks = 0;
  return {
    root,
    step({ e, tall, wide, now, dt, camera }) {
      drinks = ease(drinks, e.missionDrinks ? 1 : 0, 1 - Math.exp(-dt * 3));
      root.getWorldPosition(_a);
      _q.setFromAxisAngle(UP, -e.rotation).multiply(camera.quaternion);
      heart.quaternion.copy(_q);
      heart.position.set(0, tall * 0.55, wide * 0.5);
      heart.scale.setScalar(tall * (0.62 + 0.1 * Math.sin(now / (e.missionThirst ? 120 : 380))));
      drops.visible = drinks > 0.03;
      if (!drops.visible) return;
      // From the fire's top to its mouth, in the body's own turn.
      _b.set(HEARTH_BRAZIER.x - _a.x, HEARTH_Y + 2.6 - _a.y, HEARTH_BRAZIER.z - _a.z).applyAxisAngle(UP, -e.rotation);
      for (let i = 0; i < N; i++) {
        const k = (i / N + now / 1100) % 1, size = (0.55 - 0.3 * k) * drinks;
        _p.set(_b.x * (1 - k), _b.y + (tall * 0.6 - _b.y) * k + Math.sin(k * Math.PI) * 0.9, _b.z * (1 - k) + wide * 0.5 * k);
        drops.setMatrixAt(i, _m.compose(_p, _q, _s.set(size, size, size)));
      }
      drops.instanceMatrix.needsUpdate = true;
    },
    dispose() { halo.dispose(); sip.dispose(); heart.geometry.dispose(); drops.geometry.dispose(); drops.dispose(); },
  };
}

/** Clods that go round its feet; and while it is under, the ground humped up over it, coming. */
function earth(): Worn {
  const N = 14, g = new THREE.DodecahedronGeometry(1, 0), material = new THREE.MeshStandardMaterial({ color: '#a4754c', roughness: 1, flatShading: true }), mesh = new THREE.InstancedMesh(g, material, N);
  const hump = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 9, 1), material), root = new THREE.Group();
  mesh.castShadow = hump.castShadow = true; mesh.frustumCulled = false;
  root.add(mesh, hump);
  let under = 0;
  return {
    root,
    step({ e, wide, now, dt }) {
      const dug = e.missionGone === 'dug';
      under = ease(under, dug ? 1 : 0, 1 - Math.exp(-dt * 9));
      hump.visible = under > 0.05;
      hump.position.y = 0.1; hump.scale.set(1.25 * under, (0.75 + 0.14 * Math.sin(now / 45)) * under, 1.25 * under); hump.rotation.y = now / 160;
      for (let i = 0; i < N; i++) {
        const a = (now / (dug ? 170 : 950)) * (i % 2 ? 1 : -1) + i * 2.4, r = dug ? 0.9 + (i % 3) * 0.35 : wide * (0.85 + (i % 3) * 0.12), hop = Math.abs(Math.sin(now / (dug ? 90 : 520) + i * 1.7));
        const k = (0.13 + (i % 4) * 0.06) * (dug ? 1.4 : 1.25);
        _q.setFromEuler(_e.set(now / 300 + i, i, now / 410));
        mesh.setMatrixAt(i, _m.compose(_p.set(Math.cos(a) * r, 0.12 + hop * (dug ? 0.75 : 0.62), Math.sin(a) * r), _q, _s.set(k, k, k)));
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { g.dispose(); material.dispose(); hump.geometry.dispose(); mesh.dispose(); },
  };
}

/** Two eyes, which is all the dark leaves of it; and a breath of its own colour at its feet. */
function eyes(): Worn {
  const material = glowOf(haloPicture(), SIGNS.veiled.colour, 3.2), breath = glowOf(haloPicture(), SIGNS.veiled.colour, 0.5), root = new THREE.Group(), two = [0, 1].map(() => new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material));
  const fog = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), breath);
  for (const o of [...two, fog]) { o.renderOrder = 5; root.add(o); }
  let dark = 0;
  return {
    root,
    step({ e, size, tall, wide, now, dt, camera }) {
      dark = ease(dark, e.missionHidden && !e.missionGone ? 1 : 0.16, 1 - Math.exp(-dt * 6));
      _q.setFromAxisAngle(UP, -e.rotation).multiply(camera.quaternion);
      const blink = Math.sin(now / 2300) > 0.985 ? 0.1 : 1;
      two.forEach((o, i) => { o.position.set((i ? 1 : -1) * 0.13 * size, tall * 0.72, wide * 0.62); o.quaternion.copy(_q); o.scale.set(0.2 * size, 0.14 * size * blink, 1); });
      material.opacity = dark;
      fog.position.set(0, 0.45, 0); fog.quaternion.copy(_q); fog.scale.set(wide * 2.6, 1.1, 1); breath.opacity = dark * 0.5;
    },
    dispose() { material.dispose(); breath.dispose(); for (const o of [...two, fog]) o.geometry.dispose(); },
  };
}

/** A hand's breadth over its shoulder hangs what it has stolen, burning in that element's own light; or a hollow, waiting. */
function prize(): Worn {
  const material = glowOf(haloPicture(), '#ffffff', 1), core = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false })), halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material), root = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 6, 26), glowOf(haloPicture(), SIGNS.thieving.colour, 2.2));
  halo.renderOrder = ring.renderOrder = 5;
  root.add(core, halo, ring);
  let have = 0, was = '';
  return {
    root,
    step({ e, tall, wide, now, dt, camera }) {
      const stolen = String(e.missionStolen ?? '');
      if (stolen && stolen !== was) { const l = LIGHT[castOf(stolen)]; material.color.set(l.glow).multiplyScalar(1.5); core.material.color.set(l.glow).lerp(_white, 0.35).multiplyScalar(1.3); }
      was = stolen || was;
      have = ease(have, stolen ? 1 : 0, 1 - Math.exp(-dt * 8));
      root.position.set(wide * 1.25, tall * 0.8 + Math.sin(now / 430) * 0.1, wide * 0.4);
      _q.setFromAxisAngle(UP, -e.rotation).multiply(camera.quaternion);
      halo.quaternion.copy(_q);
      const k = Math.max(0.22, tall * 0.12);
      core.scale.setScalar(Math.max(0.001, k * have)); core.rotation.set(now / 400, now / 300, 0);
      halo.scale.setScalar(Math.max(0.001, k * 6 * have * (1 + 0.12 * Math.sin(now / 90))));
      ring.scale.setScalar(k * 1.6); ring.rotation.set(now / 700, now / 500, 0);
    },
    dispose() { material.dispose(); core.geometry.dispose(); core.material.dispose(); halo.geometry.dispose(); ring.geometry.dispose(); (ring.material as THREE.Material).dispose(); },
  };
}

/** Its second life: two hoops of light that turn about it, one across the other, and fly wide as it is spent; and the shaft it gets up in. */
function spare(): Worn {
  const light = new THREE.MeshBasicMaterial({ color: new THREE.Color(SIGNS.twice.colour).multiplyScalar(1.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), hoop = new THREE.TorusGeometry(1, 0.022, 6, 56), root = new THREE.Group();
  const hoops = [0, 1].map(() => new THREE.Mesh(hoop, light)), shaft = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 20, 1, true), tetherLight(SIGNS.twice.colour));
  for (const o of [...hoops, shaft]) { o.renderOrder = 5; root.add(o); }
  let rises = 0, left = 1;
  return {
    root,
    step({ e, tall, wide, front, now, dt }) {
      const k = 1 - Math.exp(-dt * 3.4), r = Math.max(wide, front * 0.9, tall * 0.55) * 1.12 * (1 + 1.6 * (1 - left));
      left = ease(left, e.missionUp ? 0 : 1, k); rises = ease(rises, e.missionGone === 'down' ? 1 : 0, k);
      light.opacity = left * (0.75 + 0.25 * Math.sin(now / 420));
      hoops.forEach((o, i) => { o.visible = left > 0.02; o.position.y = tall * 0.52; o.rotation.set(Math.PI / 2 + (i ? -0.55 : 0.55), now / 1300 * (i ? -1 : 1), 0, 'YXZ'); o.scale.setScalar(r); });
      shaft.visible = rises > 0.02; shaft.position.y = 3.4 * rises; shaft.scale.set(wide * 0.9 * rises, 7 * rises, wide * 0.9 * rises);
    },
    dispose() { hoop.dispose(); light.dispose(); shaft.geometry.dispose(); (shaft.material as THREE.Material).dispose(); },
  };
}

const MAKE: Readonly<Partial<Record<Nature, () => Worn>>> = { mirrored: mirror, stone: stoneFace, unburnt: mantle, many: seam, thirsting: gullet, digging: earth, veiled: eyes, thieving: prize, twice: spare };

/** From a body's own point down to its foot, less the crest it wears, which `bodyTop` counts (render/CharacterBody.tsx). */
const CROWN_M = 0.5 - 0.35;
/** One lord's, or one half's. */
export function Gear({ e }: { e: Mob }) {
  const root = useRef<THREE.Group>(null), at = useRef({ x: e.position.x, y: e.position.y, z: e.position.z, size: 0.4, turn: e.rotation });
  const told = useMemo((): Told => ({ e, size: 1, tall: 1, wide: 1, front: 1, now: 0, dt: 0, camera: new THREE.Camera() }), [e]);
  const natures = naturesOf(e), worn = useMemo(() => natures.map((n) => MAKE[n]?.()).filter((w) => w !== undefined), [natures]);
  useEffect(() => () => { for (const w of worn) w.dispose(); }, [worn]);
  useFrame(({ camera }, frameDelta) => {
    const g = root.current, a = at.current, dt = worldDelta(frameDelta), delta = realDelta(frameDelta), p = e.position;
    if (!g) return;
    // As the body itself is drawn (render/MobModel.tsx): eased to where its mind has it.
    const k = Math.hypot(p.x - a.x, p.z - a.z) > 8 ? 1 : 1 - Math.exp(-delta * (e.rushing ? 24 : 11));
    a.x = ease(a.x, p.x, k); a.y = ease(a.y, p.y, k); a.z = ease(a.z, p.z, k);
    a.turn += Math.atan2(Math.sin(e.rotation - a.turn), Math.cos(e.rotation - a.turn)) * k;
    a.size = ease(a.size, e.dyingUntil ? 0.02 : Number(e.missionSize) || 1, 1 - Math.exp(-delta * (e.dyingUntil ? 3 : 6)));
    g.position.set(a.x, a.y - 0.5, a.z); g.rotation.y = a.turn;
    const tall = Math.max(1.3, ((e.bodyTop ?? 1.6) + CROWN_M) * a.size), [w, d] = LOOKS[e.type] ?? [1, 1], wide = Math.max(0.8, ((w + d) / 4 + 0.32) * a.size);
    told.size = a.size; told.tall = tall; told.wide = wide; told.front = Math.max(0.8, (d / 2 + 0.55) * a.size); told.now = worldNow(); told.dt = dt; told.camera = camera;
    for (const o of worn) o.step(told);
  });
  const first = natures[0];
  return (
    <group ref={root} name="lord-gear">
      {worn.map((w, i) => <primitive key={i} object={w.root} />)}
      {first && <PooledLight position={[0, 3.4, 2.6]} intensity={22} distance={16} color={SIGNS[first].colour} />}
    </group>
  );
}
/** How wide and how long each kind is to look at, metres: more than what a blow finds of it. */
const LOOKS: Readonly<Record<string, readonly [number, number]>> = { spider: [1.5, 1.5], duskhound: [0.9, 1.5], moss_brute: [2.7, 1.5], emberhusk: [1.0, 0.6], skeleton: [0.8, 0.5], calderox: [1.48, 2.65], pyrehorn: [1.52, 2.36], geodolith: [1.7, 2.46], glacimane: [1.63, 2.38] };

/** The dark lamps, each on its tether to whom it feeds. */
export function Lamps({ of }: { of?: readonly Mob[] }) {
  const MOST = 3, [parts] = useState(() => {
    const cage = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.42, 0).scale(0.8, 1.35, 0.8), new THREE.MeshStandardMaterial({ color: '#1a1524', roughness: 0.5, metalness: 0.3, flatShading: true }), MOST);
    const { material, hot } = flameSheets();
    hot.value.set('#7A3CFF');
    const g = new THREE.PlaneGeometry(1, 1);
    g.translate(0, 0.42, 0);
    g.setAttribute('aOwn', new THREE.InstancedBufferAttribute(Float32Array.from([0.1, 0.45, 0.8]), 1));
    const flame = new THREE.InstancedMesh(g, material, MOST), beam = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true), tetherLight(SIGNS.tethered.colour), MOST);
    cage.castShadow = true;
    for (const o of [cage, flame, beam]) { o.frustumCulled = false; o.count = 0; }
    flame.renderOrder = beam.renderOrder = 4;
    return { cage, flame, beam };
  });
  useEffect(() => () => { for (const o of Object.values(parts)) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); o.dispose(); } }, [parts]);
  const looked = useRef(-Infinity), lit = useRef<Mob[]>([]);
  useFrame(({ camera }) => {
    const lord = of?.[0] ?? lordsUp()[0], now = worldNow();
    if (now - looked.current > 120 || now < looked.current) { looked.current = now; lit.current = lampsUp(); }
    let n = 0;
    for (const l of lit.current) {
      if (n >= MOST || !(l.health > 0) || l.dyingUntil) continue;
      const i = n++, struck = performance.now() - l.lastHit < 160 ? 1.25 : 1;
      _a.set(l.position.x, l.position.y + 0.95 + Math.sin(now / 640 + i * 2) * 0.12, l.position.z);
      parts.cage.setMatrixAt(i, _m.compose(_a, _q.setFromAxisAngle(UP, now / 1400 + i), _s.setScalar(struck)));
      parts.flame.setMatrixAt(i, _m.compose(_a, _q.setFromAxisAngle(UP, Math.atan2(camera.position.x - _a.x, camera.position.z - _a.z)), _s.set(1.35 * struck, 2.1 * struck, 1)));
      if (lord) {
        const size = Number(lord.missionSize) || 1;
        _b.set(lord.position.x, lord.position.y + 0.6 * size, lord.position.z).sub(_a);
        const far = _b.length();
        _p.copy(_a).addScaledVector(_b, 0.5);
        parts.beam.setMatrixAt(i, _m.compose(_p, _q.setFromUnitVectors(UP, _b.divideScalar(far || 1)), _s.set(0.045, far, 0.045)));
      }
    }
    parts.cage.count = parts.flame.count = n; parts.beam.count = lord ? n : 0;
    if (n) parts.cage.instanceMatrix.needsUpdate = parts.flame.instanceMatrix.needsUpdate = parts.beam.instanceMatrix.needsUpdate = true;
  });
  return <><primitive object={parts.cage} /><primitive object={parts.flame} /><primitive object={parts.beam} /></>;
}

/** Spells on their way back to the player: a hot heart, its light, and two of itself behind it. */
function Flying() {
  const MOST = 8, TAIL = 4, ref = useRef<THREE.InstancedMesh>(null);
  const [material, geometry] = useMemo(() => [new THREE.MeshBasicMaterial({ map: haloPicture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), new THREE.PlaneGeometry(1, 1)] as const, []);
  const tints = useMemo(() => new Map(['fireball', 'iceball', 'lightning', 'arcane'].map((k) => [k, new THREE.Color(LIGHT[castOf(k)].glow).multiplyScalar(2.6)])), []);
  useEffect(() => () => { material.dispose(); geometry.dispose(); }, [material, geometry]);
  useFrame(({ camera }) => {
    const mesh = ref.current;
    if (!mesh) return;
    let n = 0;
    for (const b of thrown) for (let i = 0; i < TAIL && n < MOST * TAIL; i++) {
      const back = i * 0.032, size = (1.25 - i * 0.24) * (1 + 0.1 * Math.sin(performance.now() / 40 + i));
      mesh.setMatrixAt(n, _m.compose(_p.set(b.x - b.vx * back, b.y - b.vy * back, b.z - b.vz * back), camera.quaternion, _s.setScalar(size)));
      mesh.setColorAt(n++, tints.get(b.type)!);
    }
    mesh.count = n; mesh.visible = n > 0;
    if (!n) return;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geometry, material, MOST * TAIL]} frustumCulled={false} renderOrder={6} visible={false} />;
}

/** Everything of the lords that stand now; nothing at all while none does. */
export function Fighters() {
  const [up, setUp] = useState<readonly Mob[]>([]);
  useEffect(() => {
    const id = setInterval(() => { const now = lordsUp(); setUp((was) => (was.length === now.length && was.every((e, i) => e === now[i]) ? was : now)); }, 100);
    return () => clearInterval(id);
  }, []);
  return <>{up.map((e) => <Gear key={e.id} e={e} />)}{up.length > 0 && <Lamps of={up} />}<Flying /></>;
}
