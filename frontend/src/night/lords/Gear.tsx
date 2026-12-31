// Gear.tsx: what a lord's natures look like on it, so that a child sees at once what it is and what still protects it: a mirror of turning panes, a face of
// stone, a mantle of fire, a seam it will come apart along, dark lamps on their tethers, eyes in the dark, a stolen spell held up, the light of a
// second life. All of it follows the body (`missionSize`, its `mission...` fields) and is written by hand each frame: nothing here redraws React.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { Mob } from '../../ecs/entity.ts';
import { useHeldModel } from '../../render/playerRender.tsx';
import { PooledLight } from '../../render/lightPool.jsx';
import { realDelta, worldDelta, worldNow } from '../../game/worldClock.ts';
import { castOf, LIGHT } from '../../powers/elements.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../../world/homeAnchor.ts';
import { lampsUp, lordsUp, naturesOf, thrown } from './fight.ts';
import { carve, ease, earth, gearUrl, lanterns, mirror, prize, spare, stoneFace, uncarve, type Carved, type Told, type Worn } from './carved.ts';
import { flameSheets, glowOf, haloPicture, seamLight, tetherLight } from './looks.ts';
import { SIGNS } from './signs.ts';
import type { Nature } from './rules.ts';

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), _white = new THREE.Color('#ffffff');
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

const MAKE: Readonly<Partial<Record<Nature, (c: Carved) => Worn>>> = { mirrored: mirror, stone: stoneFace, unburnt: mantle, many: seam, thirsting: gullet, digging: earth, veiled: eyes, thieving: prize, twice: spare };

/** From a body's own point down to its foot, less the crest it wears, which `bodyTop` counts (render/CharacterBody.tsx). */
const CROWN_M = 0.5 - 0.35;
/** One lord's, or one half's. */
export function Gear({ e }: { e: Mob }) {
  const root = useRef<THREE.Group>(null), at = useRef({ x: e.position.x, y: e.position.y, z: e.position.z, size: 0.4, turn: e.rotation });
  const told = useMemo((): Told => ({ e, size: 1, tall: 1, wide: 1, front: 1, now: 0, dt: 0, camera: new THREE.Camera() }), [e]);
  const natures = naturesOf(e), model = useHeldModel(gearUrl)?.gltf;
  const carved = useMemo(() => (model ? carve(model) : null), [model]), worn = useMemo(() => (carved ? natures.map((n) => MAKE[n]?.(carved)).filter((w) => w !== undefined) : []), [natures, carved]);
  useEffect(() => () => { if (carved) uncarve(carved); }, [carved]);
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
      {first && <PooledLight position={first === 'stone' ? [0, 3.6, 5.2] : [0, 3.4, 2.6]} intensity={22} distance={16} color={SIGNS[first].colour} />}
    </group>
  );
}
/** How wide and how long each kind is to look at, metres: more than what a blow finds of it. */
const LOOKS: Readonly<Record<string, readonly [number, number]>> = { spider: [1.5, 1.5], duskhound: [0.9, 1.5], moss_brute: [2.7, 1.5], emberhusk: [1.0, 0.6], skeleton: [0.8, 0.5], calderox: [1.48, 2.65], pyrehorn: [1.52, 2.36], geodolith: [1.7, 2.46], glacimane: [1.63, 2.38] };

/** The dark lamps, each on its tether to whom it feeds. */
export function Lamps({ of }: { of?: readonly Mob[] }) {
  const MOST = 3, [parts] = useState(() => {
    const { material, hot } = flameSheets();
    hot.value.set('#7A3CFF');
    const g = new THREE.PlaneGeometry(1, 1);
    g.translate(0, 0.40, 0);
    g.setAttribute('aOwn', new THREE.InstancedBufferAttribute(Float32Array.from([0.1, 0.45, 0.8]), 1));
    const flame = new THREE.InstancedMesh(g, material, MOST), beam = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true), tetherLight(SIGNS.tethered.colour), MOST);
    for (const o of [flame, beam]) { o.frustumCulled = false; o.count = 0; }
    flame.renderOrder = beam.renderOrder = 4;
    return { flame, beam };
  });
  const model = useHeldModel(gearUrl)?.gltf, carved = useMemo(() => (model ? carve(model) : null), [model]), cages = useMemo(() => (carved ? lanterns(carved, MOST) : []), [carved]);
  useEffect(() => () => { for (const m of cages) m.dispose(); if (carved) uncarve(carved); }, [cages, carved]);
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
      _m.compose(_a, _q.setFromEuler(_e.set(0.10 * Math.sin(now / 520 + i), now / 1400 + i, 0.10 * Math.cos(now / 610 + i))), _s.setScalar(2.7 * struck));
      for (const cage of cages) cage.setMatrixAt(i, _m);
      parts.flame.setMatrixAt(i, _m.compose(_a, _q.setFromAxisAngle(UP, Math.atan2(camera.position.x - _a.x, camera.position.z - _a.z)), _s.set(1.0 * struck, 1.75 * struck, 1)));
      if (lord) {
        const size = Number(lord.missionSize) || 1;
        _b.set(lord.position.x, lord.position.y + 0.6 * size, lord.position.z).sub(_a);
        const far = _b.length();
        _p.copy(_a).addScaledVector(_b, 0.5);
        parts.beam.setMatrixAt(i, _m.compose(_p, _q.setFromUnitVectors(UP, _b.divideScalar(far || 1)), _s.set(0.045, far, 0.045)));
      }
    }
    for (const cage of cages) { cage.count = n; cage.instanceMatrix.needsUpdate = true; }
    parts.flame.count = n; parts.beam.count = lord ? n : 0;
    if (n) parts.flame.instanceMatrix.needsUpdate = parts.beam.instanceMatrix.needsUpdate = true;
  });
  return <>{cages.map((m) => <primitive key={m.id} object={m} />)}<primitive object={parts.flame} /><primitive object={parts.beam} /></>;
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
      const back = i * 0.032, size = (1.25 - i * 0.24) * (1 + 0.1 * Math.sin(worldNow() / 40 + i));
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
