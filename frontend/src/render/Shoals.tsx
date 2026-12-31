import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { makeSeededRandom } from '../game/seededRandom.ts';
import { playerPoint } from '../game/playerPoint.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { lawHere, surfaceBlockUnderfoot } from '../world/climate.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { rockInTheWay } from '../world/grottoHere.ts';
import { type Asks, type Bed, BIG_SQUARE_M, bigIn, JELLY_SQUARE_M, jellyIn, SHOAL_MOST, shoalIn, SQUARE_M, type Shoal } from '../world/shoals.ts';
import { fishBody, jellyBody, mantaBody, turtleBody, type SeaBody } from './seaBodies.ts';
import { createShoalMaterial, FISH_STRIDE, seen as reach, SEEN_M, who, whoWas } from './shoalMaterial.ts';

/** Shoals drawn at once, by quality, and the share of each. */
const SHOALS = { low: 3, med: 5, high: 8 } as const, SHARE = { low: 0.6, med: 0.85, high: 1 } as const;
/** Where the sea stands over the land (world/law.ts) they swim everywhere, over the hills and between the trees, warm-water fish all, and are seen from further off. */
const overLand = (x: number, z: number): Bed => { const { groundY } = surfaceBlockUnderfoot(x, z); return { groundY, isWater: true, biome: 'jungle', top: Math.max(groundY, SEA_LEVEL) + 19 }; };
const FURTHER = 1.6;
/** From higher over the water than this nobody makes out a fish in it. */
const HIGH_M = 26;

/** Room for `most` of `body`, each to swim by its own floats. */
function company({ p, n, c, index }: SeaBody, most: number) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4));
  g.setIndex(index); g.instanceCount = 0;
  const own = new THREE.InstancedInterleavedBuffer(new Float32Array(most * FISH_STRIDE), FISH_STRIDE);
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

interface Squares<T extends Shoal> { side: number; at: (i: number, j: number, ...asks: Asks) => T | null; most: number }
const now = (x: number, z: number) => useGameStore.getState().getMobGroundLevel?.(x, z);
/** The companies in the squares round `p`, nearest first. */
function companies<T extends Shoal>(p: Readonly<{ x: number; z: number }>, { side, at, most }: Squares<T>) {
  const i0 = Math.floor(p.x / side), j0 = Math.floor(p.z / side), found: { one: T; off: number }[] = [], far = SEEN_M * reach.value, squares = Math.ceil(far / side), bed = lawHere() === 'deep' ? overLand : surfaceBlockUnderfoot;
  for (let i = i0 - squares; i <= i0 + squares; i++) for (let j = j0 - squares; j <= j0 + squares; j++) {
    if (Math.hypot((i + 0.5) * side - p.x, (j + 0.5) * side - p.z) > far + side / 2) continue;
    const one = at(i, j, bed, now);
    if (one && !rockInTheWay(one.x, one.z, one.wide)) found.push({ one, off: Math.hypot(one.x - p.x, one.z - p.z) });
  }
  return found.sort((a, b) => a.off - b.off).slice(0, most).map((f) => f.one);
}

/** What swims round the player, while there is water round them. */
export function Shoals() {
  const tier = useGameStore((s) => s.qualityTier) as keyof typeof SHOALS;
  const kit = useMemo(() => {
    const wet = createShoalMaterial('tail'), winged = createShoalMaterial('wings'), closing = createShoalMaterial('bell');
    const swims = { fish: { ...company(fishBody(), SHOALS.high * SHOAL_MOST), look: wet }, manta: { ...company(mantaBody(), 6), look: winged }, turtle: { ...company(turtleBody(), 4), look: winged }, jelly: { ...company(jellyBody(), 3 * 14), look: closing } };
    const meshes = Object.values(swims).map(({ g, look }) => { const m = new THREE.Mesh(g, look); m.frustumCulled = false; m.visible = false; m.receiveShadow = true; m.name = 'shoals'; return m; });
    return { swims, meshes, drop() { for (const { g } of Object.values(swims)) g.dispose(); wet.dispose(); winged.dispose(); closing.dispose(); } };
  }, []);
  useEffect(() => () => kit.drop(), [kit]);
  const seen = useMemo(() => ({ x: Infinity, z: Infinity, due: 0 }), []);
  useEffect(() => { seen.x = Infinity; }, [seen, tier]);

  useFrame(({ camera }) => {
    const p = camera.position, { fish, manta, turtle, jelly } = kit.swims, deep = lawHere() === 'deep', high = p.y > SEA_LEVEL + HIGH_M && !deep;
    reach.value = deep ? FURTHER : 1;
    whoWas.value.copy(who.value); who.value.copy(playerPoint(p));
    for (const m of kit.meshes) m.visible = m.geometry.instanceCount > 0 && !high;
    if (high || (Math.hypot(p.x - seen.x, p.z - seen.z) < 5 && --seen.due > 0)) return;
    Object.assign(seen, { x: p.x, z: p.z, due: 240 }); // looked at again now and then: what is built moves, and the land comes in late
    const count = { fish: 0, manta: 0, turtle: 0, jelly: 0 };
    for (const shoal of companies(p, { side: SQUARE_M, at: shoalIn, most: SHOALS[tier] })) count.fish = stock(fish.own.array as Float32Array, count.fish, shoal, SHARE[tier]);
    for (const big of companies(p, { side: BIG_SQUARE_M, at: bigIn, most: 3 })) count[big.name] = stock(kit.swims[big.name].own.array as Float32Array, count[big.name], big, 1);
    for (const some of companies(p, { side: JELLY_SQUARE_M, at: jellyIn, most: 3 })) count.jelly = stock(jelly.own.array as Float32Array, count.jelly, some, SHARE[tier]);
    for (const [to, n] of [[jelly, count.jelly], [fish, count.fish], [manta, count.manta], [turtle, count.turtle]] as const) if (n || to.g.instanceCount) { to.g.instanceCount = n; to.own.needsUpdate = true; }
  });
  return <>{kit.meshes.map((m, k) => <primitive key={k} object={m} dispose={null} />)}</>;
}
