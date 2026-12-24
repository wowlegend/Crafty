// CaveGrowth.tsx: stands up what has grown in a cave (grow.ts) while somebody is near enough to see in. It is grown again when ore is won from its
// walls, whose light it stood in, and when rock is dug away that some of it held on to.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore.jsx';
import { sureWorker } from '../../utils/sureWorker.ts';
import { CHUNK_SIZE, chunkOf } from '../../world/chunkLayout.ts';
import { fungiOf, glowOf, lampOf, rootOf } from '../../world/caves/growth.ts';
import { loadedOre } from '../../world/caves/loadedOre.ts';
import { ORE_GLOW, ORE_GLOW_M, SPOT } from '../../world/caves/ore.ts';
import type { Glow } from '../../world/caves/light.ts';
import type { Cave } from '../../world/caves/where.ts';
import { PooledLight } from '../lightPool.tsx';
import { surfacesHere } from '../surface.ts';
import CavesWorker from './caves.worker.ts?worker';
import { THREAD, STARS, fungusLamps, type Ask, type Grown, type Shape } from './grow.ts';
import { LAMPS, blackWater, fungusFlesh, threadsMaterial, timber, wetStone, type Mirrored } from './stuffs.ts';

/** How near its mouth, or any of its way, it is drawn from, metres. */
const MOUTH_M = 42, WAY_M = 24;

let worker: Worker | null = null, asked = 0;
const waiting = new Map<number, (g: Grown) => void>();
const here = (ask: Ask) => import('./grow.ts').then(({ growCave }) => growCave(ask));
function grown(ask: Ask): Promise<Grown> {
  if (typeof Worker === 'undefined') return here(ask);
  if (!worker) {
    worker = sureWorker(() => new CavesWorker());
    worker.addEventListener('message', ({ data }: MessageEvent<{ n: number; grown: Grown }>) => { waiting.get(data.n)?.(data.grown); waiting.delete(data.n); });
  }
  return new Promise((done) => { waiting.set(++asked, done); worker!.postMessage({ ...ask, n: asked }); });
}

const cellKey = (x: number, y: number, z: number) => `${x}_${y}_${z}`;
const stands = (blocks: ReadonlyMap<string, number>) => (cell: readonly [number, number, number]) => blocks.get(cellKey(...cell)) !== 0;

/** The light of the ore that is left in a cave's walls. */
function oreGlows(cave: Cave): Glow[] {
  const out: Glow[] = [];
  for (let cz = chunkOf(cave.z0); cz <= chunkOf(cave.z1); cz++) for (let cx = chunkOf(cave.x0); cx <= chunkOf(cave.x1); cx++) {
    const spots = loadedOre.chunks.get(`${cx}_${cz}`);
    if (spots) for (let o = 0; o < spots.length; o += SPOT) out.push({ x: cx * CHUNK_SIZE + spots[o] + spots[o + 3] * 0.4, y: spots[o + 1] + spots[o + 4] * 0.4, z: cz * CHUNK_SIZE + spots[o + 2] + spots[o + 5] * 0.4, colour: ORE_GLOW[spots[o + 6]], r: ORE_GLOW_M });
  }
  return out;
}

function shape(s: Shape) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(s.normal, 4, true));
  g.setAttribute('tone', new THREE.BufferAttribute(s.tone, 4, true));
  g.setAttribute('lit', new THREE.BufferAttribute(s.lit, 4, true));
  if (s.own) g.setAttribute('own', new THREE.BufferAttribute(s.own, 3));
  g.setIndex(new THREE.BufferAttribute(s.index, 1));
  return g;
}
/** Two squares for each thread of glow-worms: the thread, and the light at its root. */
function threads(of: Float32Array) {
  const g = new THREE.InstancedBufferGeometry(), all = new THREE.InstancedInterleavedBuffer(of, THREAD);
  const corner = [0, 1].flatMap((light) => [[-1, 0], [1, 0], [-1, 1], [1, 1]].flatMap(([x, y]) => [x, y, light]));
  g.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 3));
  g.setAttribute('position', new THREE.Float32BufferAttribute(corner, 3));
  g.setAttribute('at', new THREE.InterleavedBufferAttribute(all, 3, 0));
  g.setAttribute('like', new THREE.InterleavedBufferAttribute(all, 3, 3));
  g.setIndex([0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7]);
  g.instanceCount = of.length / THREAD;
  return g;
}

/** What is lit in a room, as its water mirrors it: the brightest near it. */
function mirrored(lamps: readonly Glow[], cave: Cave, x: number, z: number): Mirrored {
  const near = lamps.filter((l) => Math.hypot(l.x - x, l.z - z) < 14).sort((a, b) => Math.max(...b.colour) - Math.max(...a.colour)).slice(0, LAMPS);
  return {
    at: Array.from({ length: LAMPS }, (_, i) => { const l = near[i]; return l ? new THREE.Vector4(l.x - cave.mouth.x, l.y - cave.mouth.y, l.z - cave.mouth.z, 1) : new THREE.Vector4(0, -99, 0, 1); }),
    colour: Array.from({ length: LAMPS }, (_, i) => { const l = near[i]; return l ? new THREE.Vector4(...l.colour, 0) : new THREE.Vector4(); }),
  };
}

type Part = readonly [name: string, shape: THREE.BufferGeometry, stuff: THREE.Material];
const rid = (parts: readonly Part[], keep: ReadonlySet<THREE.Material>) => { for (const [, g, m] of parts) { g.dispose(); if (!keep.has(m)) m.dispose(); } };

export function CaveGrowth({ cave }: { cave: Cave }) {
  const [near, setNear] = useState(false), [parts, setParts] = useState<readonly Part[]>([]), blocks = useGameStore((s) => s.worldBlocks);
  const own = useMemo(() => ({ stone: wetStone(), wood: timber(), flesh: fungusFlesh(glowOf(cave.tier)), worms: threadsMaterial(glowOf(cave.tier)) }), [cave]);
  const held = useRef({ roots: new Int32Array(), told: '', ore: -1, looked: 0 });
  useEffect(() => () => { for (const m of Object.values(own)) m.dispose(); }, [own]);

  useFrame(({ camera, clock }) => {
    if (clock.elapsedTime - held.current.looked < 0.3) return;
    held.current.looked = clock.elapsedTime;
    const { x, y, z } = camera.position, more = near ? 6 : 0;
    const is = Math.hypot(x - cave.mouth.x, z - cave.mouth.z) < MOUTH_M + more || cave.nodes.some((n, i) => i >= cave.roof && Math.hypot(n.x - x, n.y - y, n.z - z) < WAY_M + more);
    if (is !== near) setNear(is);
    // Ore comes with its chunks and goes with the pick: what is left of it, in one word.
    if (near && held.current.ore !== loadedOre.version) { held.current.ore = loadedOre.version; setOre(oreGlows(cave).map((g) => `${g.x} ${g.y}`).join()); }
  });
  const [ore, setOre] = useState('');

  useEffect(() => {
    if (!near) return;
    let on = true;
    const { roots, told } = held.current, gone: number[] = [], stand = stands(blocks);
    for (let i = 0; i < roots.length; i += 3) if (!stand([roots[i], roots[i + 1], roots[i + 2]])) gone.push(i / 3);
    const now = `${gone.join()} ${ore}`;
    if (now === told) return;
    const lamps = [...oreGlows(cave), ...fungusLamps(cave, stand)];
    void Promise.all([grown({ cave, gone, glows: lamps, fine: useGameStore.getState().qualityTier === 'high' }), surfacesHere(['rock', 'bark'])]).then(([g]) => {
      if (!on) return;
      Object.assign(held.current, { roots: g.roots, told: now });
      setParts([
        ['stone', shape(g.stone), own.stone], ['wood', shape(g.wood), own.wood], ['fungi', shape(g.fungi), own.flesh], ['worms', threads(g.threads), own.worms],
        ...g.pools.map((p): Part => {
          const face = new THREE.BufferGeometry(), stars = new THREE.DataTexture(p.stars, STARS, STARS);
          face.setAttribute('position', new THREE.BufferAttribute(p.position, 3));
          face.setAttribute('deep', new THREE.BufferAttribute(p.deep, 1));
          face.setIndex(new THREE.BufferAttribute(p.index, 1));
          stars.needsUpdate = true;
          const half = (STARS * 0.7) / 2, water = blackWater(mirrored(lamps, cave, p.x0 + half + cave.mouth.x, p.z0 + half + cave.mouth.z), stars, p.roof, p.x0, p.z0, glowOf(cave.tier));
          water.addEventListener('dispose', () => stars.dispose());
          return ['water', face, water];
        }),
      ]);
    });
    return () => { on = false; };
  }, [cave, near, blocks, ore, own, parts]); // and once more when it is grown: something of it may have been dug away before anyone came
  useEffect(() => () => rid(parts, new Set(Object.values(own))), [parts, own]);

  // The rock has the fungi's light of its own (world/caves/light.ts); a body that walks by the great ones needs a lamp.
  const lamps = useMemo(() => {
    const c = glowOf(cave.tier), most = Math.max(...c), color = new THREE.Color(c[0] / most, c[1] / most, c[2] / most);
    return fungiOf(cave).filter((f) => f.tall > 1 && !f.shelf).map((f) => { const { x, y, z } = lampOf(f); return { cell: rootOf(f), position: [x - cave.mouth.x + f.n.x * 0.7, y - cave.mouth.y, z - cave.mouth.z + f.n.z * 0.7] as [number, number, number], color }; });
  }, [cave]);

  return near && (
    <group position={[cave.mouth.x, cave.mouth.y, cave.mouth.z]}>
      {parts.map(([name, g, m], i) => <mesh key={`${name}${i}`} name={`cave-${name}`} geometry={g} material={m} frustumCulled={name !== 'worms'} receiveShadow={name !== 'water' && name !== 'worms'} renderOrder={name === 'water' ? 1 : name === 'worms' ? 2 : 0} />)}
      {lamps.map(({ cell, position, color }) => blocks.get(cellKey(...cell)) !== 0 && <PooledLight key={cell.join()} position={position} color={color} intensity={2.6} distance={7} decay={1.6} />)}
    </group>
  );
}
