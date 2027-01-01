// Wake.tsx — what the ship does to the water: the foam that runs along her side, the trail she leaves, and the spray her
// bow throws. All of it lies in the world and is worked out on the processor, a few hundred corners and drops, so one
// standard material draws it on either renderer and the hour's own light is on it. On the air she leaves the same trail, of light: it hangs where her keel was.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { worldDelta, worldNow } from '../game/worldClock.js';
import { seaFaceAt } from '../world/seaFace.ts';
import { surfaceBlockAt } from '../world/climate.js';
import { SEA_LEVEL } from '../world/oceanProfile.js';
import { halfBeam, STERN_Z } from './shipShape.js';
import { headway } from './sail.ts';
import { onShip, shipHull, splashes } from './ship.ts';
import { gun } from './gun.ts';
import { seen } from './shots.ts';
import { clamp01, roll } from '../utils/maths.ts';

/** Foam as a picture: torn lace of two sizes over a thin white, that tiles both ways. */
function foamPicture() {
  const S = 128, px = new Uint8Array(S * S * 4);
  const points = (cells: number, salt: number) => ({ cells, at: Float64Array.from({ length: cells * cells * 2 }, (_, i) => roll((i >> 1) + salt, 1 + (i & 1))) });
  const lace = (x: number, y: number, { cells, at }: ReturnType<typeof points>) => {
    const size = S / cells, ci = Math.floor(x / size), cj = Math.floor(y / size);
    let a = 1e9, b = 1e9;
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
      const k = (((j + cells) % cells) * cells + ((i + cells) % cells)) * 2;
      const dx = x / size - i - at[k], dy = y / size - j - at[k + 1], d = Math.sqrt(dx * dx + dy * dy);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return clamp01(1.15 - (b - a) * 2.1);
  };
  const big = points(7, 0), small = points(15, 900);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const wide = lace(x, y, big), fine = lace(x, y, small), i = (y * S + x) * 4;
    px[i] = px[i + 1] = px[i + 2] = 255;
    px[i + 3] = 255 * clamp01(0.16 + 0.75 * wide * wide + 0.6 * fine * fine * (0.35 + 0.65 * wide));
  }
  const t = new THREE.DataTexture(px, S, S);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
/** One soft drop. */
function dropPicture() {
  const S = 32, px = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const d = Math.hypot(x - 15.5, y - 15.5) / 15.5, i = (y * S + x) * 4;
    px[i] = px[i + 1] = px[i + 2] = 255;
    px[i + 3] = 255 * clamp01(1 - d) ** 0.8;
  }
  const t = new THREE.DataTexture(px, S, S);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function ribbon(rows: number, cols: number) {
  const g = new THREE.BufferGeometry(), n = rows * cols;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4).fill(1), 4));
  const index: number[] = [];
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    const a = r * cols + c, b = a + cols;
    index.push(a, b, a + 1, b, b + 1, a + 1); // its face up
  }
  g.setIndex(index);
  return g;
}

const TRAIL = 72, TRAIL_COLS = 7, EVERY_M = 1.15, LASTS_S = 7.5;
/** What she drove at, as a share of all she can, and left foam nobody can see. */
const FAINT = 0.01;
const SIDE = 34;
const DROPS = 220;
/** Over the drawn water by this much, m: the sea's sheet is a coarse one and cuts the corners off a small wave. */
const LIFT = 0.1;

/** Every ball there may be in the air: this player's own, and a friend's as it is only seen. */
const BALLS = [...gun.balls, ...seen];
const _p = new THREE.Vector3(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _c = new THREE.Color();

export function Wake() {
  const camera = useThree((s) => s.camera);
  const drops = useRef<THREE.InstancedMesh>(null);
  const trailMesh = useRef<THREE.Mesh>(null), sideMesh = useRef<THREE.Mesh>(null);
  const made = useMemo(() => {
    const foam = foamPicture(), drop = dropPicture();
    const water = (opacity: number) => new THREE.MeshStandardMaterial({ map: foam, vertexColors: true, transparent: true, opacity, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
    return {
      foam, drop, trail: ribbon(TRAIL, TRAIL_COLS), side: ribbon(SIDE * 2 + 1, 3), trailMat: water(0.92), sideMat: water(1),
      dropMat: new THREE.MeshLambertMaterial({ map: drop, transparent: true, depthWrite: false }),
      // Each drop: place, speed, age, life, size, and what it is made of (0 water, 1 smoke, 2 fire, 3 light).
      d: Array.from({ length: DROPS }, () => ({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, t: 9, life: 1, size: 0.2, kind: 0 })),
      // Where she has been: the middle of her wake, the way across it, when, and how hard she drove.
      past: [] as { x: number; y: number | null; z: number; nx: number; nz: number; at: number; k: number; u: number }[], // `y`: in the air, how high
      next: 0, owed: 0, run: 0, recoil: 0,
    };
  }, []);
  useEffect(() => () => { for (const x of [made.foam, made.drop, made.trail, made.side, made.trailMat, made.sideMat, made.dropMat]) x.dispose(); }, [made]);

  const toss = (x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, kind = 0) => {
    const d = made.d[made.next];
    made.next = (made.next + 1) % DROPS;
    Object.assign(d, { x, y, z, vx, vy, vz, t: 0, life, size, kind });
  };
  const burst = (x: number, y: number, z: number, n: number, out: number, up: number, size: number, kind = 0) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random());
      toss(x + Math.cos(a) * r * 0.8, y, z + Math.sin(a) * r * 0.8, Math.cos(a) * r * out, up * (0.45 + 0.65 * Math.random()), Math.sin(a) * r * out, 0.6 + Math.random() * 0.8, size * (0.6 + Math.random() * 0.8), kind);
    }
  };

  useFrame((_, delta) => {
    const dt = worldDelta(delta) as number, h = shipHull(), v = headway(h), now = worldNow() / 1000;
    const near = Math.hypot(camera.position.x - h.x, camera.position.z - h.z) < 260;
    for (const m of [trailMesh.current, sideMesh.current, drops.current]) if (m) m.visible = near;
    if (!near || dt <= 0) { splashes.length = gun.landed.length = 0; return; }
    const drive = clamp01(Math.abs(v) / 20), wet = h.air < 0.12 ? 1 : 0, y = h.sky ? h.y - 0.9 : null, leaves = h.sky || wet;
    const fx = -Math.sin(h.yaw), fz = -Math.cos(h.yaw), rx = Math.cos(h.yaw), rz = -Math.sin(h.yaw);

    // --- The trail.
    const sx = h.x - fx * (STERN_Z - 0.8), sz = h.z - fz * (STERN_Z - 0.8);
    const { past } = made;
    const last = past[0];
    if (!last || Math.hypot(sx - last.x, sz - last.z) > EVERY_M) {
      made.run += last ? Math.min(4, Math.hypot(sx - last.x, sz - last.z)) : 0;
      if (last && Math.hypot(sx - last.x, sz - last.z) > 12) past.length = 0; // she was put somewhere else
      past.unshift({ x: sx, y, z: sz, nx: rx, nz: rz, at: now, k: drive * leaves, u: made.run });
      if (past.length > TRAIL - 1) past.pop();
    }
    // At rest there is none to see, and it was the dearest thing in the cove: seventy rows laid on the waves for nobody.
    const trails = drive * leaves > FAINT || past.some((p) => p.k > FAINT && now - p.at < LASTS_S);
    if (trailMesh.current) trailMesh.current.visible = trails;
    if (trails) {
      const P = made.trail.attributes.position as THREE.BufferAttribute, U = made.trail.attributes.uv as THREE.BufferAttribute, C = made.trail.attributes.color as THREE.BufferAttribute;
      const head = { x: sx, y, z: sz, nx: rx, nz: rz, at: now, k: drive * leaves, u: made.run + (last ? Math.hypot(sx - last.x, sz - last.z) : 0) };
      for (let r = 0; r < TRAIL; r++) {
        const p = r === 0 ? head : past[Math.min(past.length - 1, r - 1)] ?? head;
        const age = now - p.at, old = clamp01(age / LASTS_S), wide = 1.5 + 4.6 * Math.sqrt(old) * (0.5 + p.k * 0.8);
        const strong = p.k * (1 - old) * (r >= past.length ? 0 : 1);
        for (let c = 0; c < TRAIL_COLS; c++) {
          const t = (c / (TRAIL_COLS - 1)) * 2 - 1, i = r * TRAIL_COLS + c, x = p.x + p.nx * t * wide, z = p.z + p.nz * t * wide;
          P.setXYZ(i, x, p.y === null ? seaFaceAt(x, z) + LIFT : p.y + 0.5 * Math.sin(p.u * 0.21 + t * 1.3) * old, z);
          // The lace of it drawn out long is silk, and no foam.
          if (p.y === null) U.setXY(i, t * wide * 0.2 + 0.5, p.u * 0.2); else U.setXY(i, t * 1.6 + 0.5, p.u * 0.009);
          // Two bright edges where the bow waves run, and the churn of her keel between them, which goes first.
          const edge = Math.exp(-((Math.abs(t) - 0.74) ** 2) / 0.02), mid = Math.exp(-(t * t) / 0.16) * (1 - old) ** 1.5;
          if (p.y === null) C.setXYZ(i, 1, 1, 1); else C.setXYZ(i, 2.6 - old, 1.75 - 0.6 * old, 0.72 - 0.2 * old);
          C.setW(i, Math.abs(t) > 0.98 ? 0 : p.y === null ? clamp01((edge * 0.8 + mid * 1.3 + 0.12) * strong * 1.5) : clamp01((edge * 0.7 + mid * 0.45) * p.k * (1 - old) ** 1.6 * (r >= past.length ? 0 : 1) * 0.9));
        }
      }
      P.needsUpdate = U.needsUpdate = C.needsUpdate = true;
    }

    // --- The foam along her side: from her bow aft on each hand, thrown wide at speed.
    {
      const P = made.side.attributes.position as THREE.BufferAttribute, U = made.side.attributes.uv as THREE.BufferAttribute, C = made.side.attributes.color as THREE.BufferAttribute;
      for (let i = 0; i <= SIDE * 2; i++) {
        const s = i / SIDE - 1, along = Math.abs(s), z0 = -8.7 + along * 16.6; // -1 her port quarter, 0 the stem, 1 her starboard quarter
        const hug = halfBeam(Math.min(z0, STERN_Z - 0.05)) * 0.9, hand = s < 0 ? -1 : 1;
        const throwOut = (0.25 + drive * (0.4 + 1.9 * along)) * (1 - 0.25 * along);
        for (let c = 0; c < 3; c++) {
          const o = hug - 0.25 + (c * 0.5) * (throwOut + 0.25), lx = hand * o;
          const x = h.x + rx * lx - fx * z0, z = h.z + rz * lx - fz * z0;
          const k = i * 3 + c;
          P.setXYZ(k, x, seaFaceAt(x, z) + LIFT + (c === 0 ? 0.1 : c === 1 ? 0.12 + drive * 0.5 * Math.exp(-along * 6) : 0), z);
          U.setXY(k, c * 0.5 * throwOut * 0.5, along * 4 * hand - made.run * 0.12);
          C.setXYZW(k, 1, 1, 1, clamp01((c === 2 ? 0 : c === 1 ? 0.35 + drive * 0.9 : 0.5 + drive * 0.5) * (1.15 - along * 0.55) * Math.min(1, (1 - along) * 5)) * wet);
        }
      }
      P.needsUpdate = U.needsUpdate = C.needsUpdate = true;
    }

    // --- Spray.
    if (wet && v > 5) {
      made.owed += dt * (v - 5) * 6.5 * (h.gust > 0 ? 1.7 : 1);
      while (made.owed >= 1) {
        made.owed -= 1;
        const hand = Math.random() < 0.5 ? -1 : 1, z0 = -8.4 + Math.random() * 1.8;
        const lx = hand * (halfBeam(z0) * 0.8 + 0.1), x = h.x + rx * lx - fx * z0, z = h.z + rz * lx - fz * z0;
        const out = (1.4 + Math.random() * 2.6) * (0.5 + drive), up = (1.6 + Math.random() * 3.2) * (0.4 + drive);
        toss(x, seaFaceAt(x, z) + 0.15, z, h.vx * 0.62 + rx * hand * out, up, h.vz * 0.62 + rz * hand * out, 0.45 + Math.random() * 0.5, 0.16 + Math.random() * 0.34 * (0.6 + drive));
      }
    }
    // On the air sparks of her light fall from her keel.
    if (h.sky) {
      made.owed += dt * (10 + 46 * drive);
      while (made.owed >= 1) {
        made.owed -= 1;
        const z0 = -7 + Math.random() * 14, lx = (Math.random() - 0.5) * 1.6;
        toss(h.x + rx * lx - fx * z0, h.y - 0.9 - Math.random() * 0.3, h.z + rz * lx - fz * z0, h.vx * 0.5 + (Math.random() - 0.5) * 2, -1 - Math.random() * 2.4, h.vz * 0.5 + (Math.random() - 0.5) * 2, 0.9 + Math.random() * 1.1, 0.07 + Math.random() * 0.13, 3);
      }
    }
    for (const s of splashes) {
      const n = s.kind === 'land' ? 46 : 22;
      for (let i = 0; i < n * s.power; i++) {
        const hand = i % 2 ? 1 : -1, z0 = s.kind === 'land' ? -8 + Math.random() * 11 : -4 + Math.random() * 11;
        const lx = hand * (halfBeam(z0) + 0.1), x = h.x + rx * lx - fx * z0, z = h.z + rz * lx - fz * z0, out = 2.5 + Math.random() * 5 * s.power;
        toss(x, seaFaceAt(x, z) + 0.2, z, h.vx * 0.5 + rx * hand * out, 2.5 + Math.random() * 5.5 * s.power, h.vz * 0.5 + rz * hand * out, 0.7 + Math.random() * 0.7, 0.3 + Math.random() * 0.6);
      }
    }
    splashes.length = 0;
    for (const at of gun.landed) {
      if (at.water) { burst(at.x, SEA_LEVEL + 0.2, at.z, 40, 3.2, 12, 0.7); burst(at.x, SEA_LEVEL + 0.2, at.z, 14, 6, 4, 0.5); }
      else { burst(at.x, at.y + 0.3, at.z, 14, 5, 5, 0.9, 2); burst(at.x, at.y + 0.4, at.z, 22, 3.5, 4.5, 1.2, 1); }
    }
    gun.landed.length = 0;
    const fired = gun.recoil > made.recoil;
    made.recoil = gun.recoil;
    if (fired) {
      onShip({ x: -Math.sin(gun.yaw) * 1.5, y: 3.35, z: -6.9 - Math.cos(gun.yaw) * 1.5 }, _p);
      const a = h.yaw + gun.yaw, dx = -Math.sin(a), dz = -Math.cos(a);
      for (let i = 0; i < 18; i++) { const k = 3 + Math.random() * 9; toss(_p.x, _p.y, _p.z, h.vx + dx * k + (Math.random() - 0.5) * 2.4, 0.6 + Math.random() * 1.6, h.vz + dz * k + (Math.random() - 0.5) * 2.4, 0.5 + Math.random() * 0.7, 0.5 + Math.random() * 0.6, i < 5 ? 2 : 1); }
    }
    for (const b of BALLS) if (b.on && Math.random() < dt * 60) toss(b.at.x, b.at.y, b.at.z, 0, 0.3, 0, 0.5, 0.45, 1);

    const mesh = drops.current;
    if (mesh) {
      let n = 0;
      _q.copy(camera.quaternion);
      for (const d of made.d) {
        d.t += dt;
        if (d.t >= d.life) continue;
        const drag = d.kind === 0 ? 0.4 : 2.6;
        d.vx *= Math.exp(-drag * dt); d.vz *= Math.exp(-drag * dt);
        d.vy += (d.kind === 0 ? -13 : d.kind === 3 ? 0.8 : 1.2) * dt;
        d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
        const k = d.t / d.life, grow = d.kind === 0 ? 0.7 + k * 1.2 : d.kind === 3 ? 1 : 0.8 + k * 2.6, fade = d.kind === 0 ? 1 - k * k : 1 - k;
        const size = d.size * grow * (0.35 + 0.65 * fade) * (k > 0.85 ? (1 - k) / 0.15 : 1);
        mesh.setMatrixAt(n, _m.compose(_p.set(d.x, d.y, d.z), _q, _s.set(size, size, size)));
        mesh.setColorAt(n, d.kind === 3 ? _c.setRGB(5, 3, 0.9) : d.kind === 2 ? _c.setRGB(4 * (1 - k), 1.7 * (1 - k), 0.4 * (1 - k)) : d.kind === 1 ? _c.setScalar(0.72 - k * 0.2) : _c.setRGB(0.94, 0.99, 1));
        n++;
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  });

  return (
    <group name="ship-wake">
      <mesh ref={trailMesh} geometry={made.trail} material={made.trailMat} frustumCulled={false} renderOrder={2} receiveShadow />
      <mesh ref={sideMesh} geometry={made.side} material={made.sideMat} frustumCulled={false} renderOrder={2} />
      <instancedMesh ref={drops} args={[undefined, made.dropMat, DROPS]} frustumCulled={false} renderOrder={4}>
        <planeGeometry args={[1, 1]} />
      </instancedMesh>
      <Shots />
    </group>
  );
}

/** The balls in the air, and the ring on the water where the next one would fall. */
function Shots() {
  const balls = useRef<(THREE.Mesh | null)[]>([]), ring = useRef<THREE.Group>(null);
  useFrame(() => {
    BALLS.forEach((b, i) => { const m = balls.current[i]; if (m) { m.visible = b.on; m.position.copy(b.at); } });
    const g = ring.current;
    if (!g) return;
    g.visible = gun.aimed;
    if (!g.visible) return;
    const { x, z, y } = gun.mark, wet = (surfaceBlockAt(x, z).groundY as number) < SEA_LEVEL;
    g.position.set(x, wet && y < SEA_LEVEL + 1 ? seaFaceAt(x, z) + 0.35 : y + 0.4, z);
    const t = worldNow() / 1000, s = 1 + 0.06 * Math.sin(t * 5);
    g.scale.set(s, 1, s);
    g.rotation.y = t * 0.6;
  });
  return (
    <>
      {BALLS.map((_, i) => (
        <mesh key={i} ref={(m) => { balls.current[i] = m; }} visible={false} castShadow>
          <sphereGeometry args={[0.26, 14, 10]} />
          <meshStandardMaterial color="#23262c" roughness={0.45} metalness={0.7} />
        </mesh>
      ))}
      <group ref={ring} visible={false}>
        {[0, 1, 2, 3].map((k) => (
          <mesh key={k} rotation={[-Math.PI / 2, 0, 0]} renderOrder={6}>
            <ringGeometry args={[1.9, 2.25, 14, 1, (k * Math.PI) / 2 + 0.2, Math.PI / 2 - 0.4]} />
            <meshBasicMaterial color="#FFE08A" transparent opacity={0.85} depthWrite={false} depthTest={false} side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
        ))}
      </group>
    </>
  );
}
