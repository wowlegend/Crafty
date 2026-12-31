import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { makeSeededRandom } from '../game/seededRandom.ts';
import { playerPoint } from '../game/playerPoint.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { surfaceBlockUnderfoot } from '../world/climate.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { SHOAL_MOST, shoalIn, SQUARE_M, type Shoal } from '../world/shoals.ts';
import { createShoalMaterial, FISH_STRIDE, SEEN_M, who, whoWas } from './shoalMaterial.ts';

/** Shoals drawn at once, by quality, and the share of each. */
const SHOALS = { low: 3, med: 5, high: 8 } as const, SHARE = { low: 0.6, med: 0.85, high: 1 } as const;
/** From higher over the water than this nobody makes out a fish in it. */
const HIGH_M = 26;

/** One fish a metre long, its nose toward -z: a body of rings, a forked tail and fins. */
function fish() {
  const p: number[] = [], n: number[] = [], c: number[] = [], index: number[] = [], SIDES = 8, RINGS = 9;
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, down: number, bar: number, eye: number, thin: number) => { p.push(x, y, z); n.push(nx, ny, nz); c.push(down, bar, eye, thin); return p.length / 3 - 1; };
  const bar = (z: number) => Math.max(0, Math.sin(z * 21 + 1.2)) ** 0.7;
  for (let i = 0; i <= RINGS; i++) {
    const u = i / RINGS, z = -0.5 + u * 0.74, full = u < 0.36 ? Math.sin((u / 0.36) * Math.PI * 0.5) ** 0.7 : 1 - 0.85 * ((u - 0.36) / 0.64) ** 1.4;
    for (let j = 0; j < SIDES; j++) {
      const a = ((j + 0.5) / SIDES) * Math.PI * 2, s = Math.sin(a), k = Math.cos(a);
      put(k * full * 0.075, s * full * 0.15, z, k, s * 0.5, u < 0.3 ? -0.5 : 0.2, Math.min(1, Math.max(0, 0.75 - s * 0.95)), u > 0.18 ? bar(z) : 0, 0, 0);
    }
  }
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < SIDES; j++) { const a = i * SIDES + j, b = i * SIDES + ((j + 1) % SIDES); index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES); }
  const fin = (points: readonly (readonly [number, number])[], down: number, x = 0) => { const at = points.map(([z, y]) => put(x, y, z, 0.8, 0.5, 0, down, 0.6, 0, 1)); for (let i = 1; i + 1 < at.length; i++) index.push(at[0]!, at[i]!, at[i + 1]!); };
  fin([[0.2, 0], [0.24, 0.03], [0.5, 0.2], [0.4, 0.02], [0.4, -0.02], [0.5, -0.2], [0.24, -0.03]], 0.4);
  fin([[-0.18, 0.13], [-0.02, 0.235], [0.16, 0.13], [0.1, 0.08]], 0.1);
  fin([[0.02, -0.12], [0.14, -0.2], [0.18, -0.07]], 0.5);
  for (const s of [-1, 1]) {
    const a = put(s * 0.06, -0.03, -0.22, s, 0.3, 0, 0.7, 0, 0, 1), b = put(s * 0.15, -0.06, -0.08, s, 0.3, 0, 0.7, 0, 0, 1), d = put(s * 0.07, -0.09, -0.12, s, 0.3, 0, 0.7, 0, 0, 1);
    index.push(a, b, d);
    const mid = put(s * 0.068, 0.035, -0.395, s, 0.2, -0.3, 1, 0, 1, 0), ring = Array.from({ length: 6 }, (_, k) => { const q = (k / 6) * Math.PI * 2; return put(s * 0.056, 0.035 + Math.sin(q) * 0.03, -0.395 + Math.cos(q) * 0.024, s, 0.2, -0.3, 1, 0, 1, 0); });
    for (let k = 0; k < 6; k++) index.push(mid, ring[k]!, ring[(k + 1) % 6]!);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4));
  g.setIndex(index); g.instanceCount = 0;
  const own = new THREE.InstancedInterleavedBuffer(new Float32Array(SHOALS.high * SHOAL_MOST * FISH_STRIDE), FISH_STRIDE);
  own.setUsage(THREE.StaticDrawUsage);
  ['iHome', 'iRound', 'iOwn', 'iBack', 'iSide', 'iBars'].forEach((name, k) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(own, 4, k * 4)));
  return { g, own };
}

const _c = new THREE.Color();
/** Writes `shoal`'s fish from number `first` on; answers the next number. */
function stock(to: Float32Array, first: number, { x, y, z, wide, rise, turn, kind }: Shoal, share: number) {
  const r = makeSeededRandom(`shoal ${x.toFixed(1)} ${z.toFixed(1)}`), many = Math.round(kind.many * share), rgb = (h: string) => _c.set(h).toArray();
  const back = rgb(kind.back), side = rgb(kind.side), bars = rgb(kind.bars);
  for (let k = 0; k < many; k++) {
    // Thickest in the middle, and drawn out along the way they go.
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * kind.apart * 0.62, size = kind.long * (0.8 + 0.4 * r());
    to.set([x, y, z, wide, rise, turn, kind.speed / wide, ((r() + r()) * kind.apart * 1.5) / wide, Math.cos(a) * d, Math.sin(a) * Math.min(d * 0.6, 0.5), kind.tall, size, ...back, r(), ...side, kind.barred, ...bars, 0], (first + k) * FISH_STRIDE);
  }
  return first + many;
}

/** The fish round the player, while there is water round them. */
export function Shoals() {
  const tier = useGameStore((s) => s.qualityTier) as keyof typeof SHOALS;
  const { g, own } = useMemo(fish, []), material = useMemo(createShoalMaterial, []);
  const mesh = useMemo(() => { const m = new THREE.Mesh(g, material); m.frustumCulled = false; m.visible = false; m.receiveShadow = true; m.name = 'shoals'; return m; }, [g, material]);
  useEffect(() => () => { g.dispose(); material.dispose(); }, [g, material]);
  const seen = useMemo(() => ({ x: Infinity, z: Infinity, due: 0 }), []);
  useEffect(() => { seen.x = Infinity; }, [seen, tier]);

  useFrame(({ camera }) => {
    const p = camera.position;
    whoWas.value.copy(who.value); who.value.copy(playerPoint(p));
    mesh.visible = g.instanceCount > 0 && p.y < SEA_LEVEL + HIGH_M;
    if (p.y > SEA_LEVEL + HIGH_M || (Math.hypot(p.x - seen.x, p.z - seen.z) < 5 && --seen.due > 0)) return;
    Object.assign(seen, { x: p.x, z: p.z, due: 240 }); // looked at again now and then: what is built moves, and the land comes in late
    const { getMobGroundLevel } = useGameStore.getState(), reach = SEEN_M + SQUARE_M / 2, i0 = Math.floor(p.x / SQUARE_M), j0 = Math.floor(p.z / SQUARE_M), found: { shoal: Shoal; off: number }[] = [];
    for (let i = i0 - 2; i <= i0 + 2; i++) for (let j = j0 - 2; j <= j0 + 2; j++) {
      if (Math.hypot((i + 0.5) * SQUARE_M - p.x, (j + 0.5) * SQUARE_M - p.z) > reach) continue;
      const shoal = shoalIn(i, j, surfaceBlockUnderfoot, (x, z) => getMobGroundLevel?.(x, z));
      if (shoal) found.push({ shoal, off: Math.hypot(shoal.x - p.x, shoal.z - p.z) });
    }
    found.sort((a, b) => a.off - b.off);
    let n = 0;
    for (const { shoal } of found.slice(0, SHOALS[tier])) n = stock(own.array as Float32Array, n, shoal, SHARE[tier]);
    g.instanceCount = n; own.needsUpdate = true;
  });
  return <primitive object={mesh} dispose={null} />;
}
