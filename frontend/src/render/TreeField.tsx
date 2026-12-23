// The world's trees, drawn (render/trees): the forest deals the standing trees to near, mid and far draws each frame, and
// this mounts a mesh for each draw as its shape first comes into the world. A worker grows the shapes and unpacks
// their textures. This module is one lazy chunk, mounted once the world streams.
import { useEffect, useMemo, useRef } from 'react';
import type { Camera, Group, Mesh } from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import TreeModelsWorker from './trees/treeModels.worker.ts?worker';
import { createForest, LEVEL_AT, type Draw, type TreeKind } from './trees/forest.ts';
import { treePainter, type PlainPainter, type PoolPainter } from './trees/treePainter.ts';
import type { Grown } from './trees/treeGeometry.ts';
import { foliageLayers, foliageTextures, type FoliageLayers } from './trees/foliage.ts';
import { TREE_KIND } from '../world/treeKinds.ts';
import { loadedTrees } from '../world/loadedTrees.ts';
import { getClimateSeed } from '../world/climate.ts';
import { greatTreesAround, greatTreesKnown } from './trees/greatTrees.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { skyFrameRef } from './mood.ts';
import { markShadowCastersChanged } from './shadowSchedule.ts';
import { drawsPieces } from './quickDraws.ts';
import { crowns, thickOn } from './sward/crowns.ts';
import { useWebGPUCanvas } from './webgpuCanvas.ts';
import { SLOT_RETRIES, SLOT_RETRY_MS } from '../utils/late.ts';

/** How far off a great tree is drawn, metres, and how far the player walks before they are looked for again. */
const GREAT_SIGHT = 1100;
const GREAT_STEP = 48;

/** What the stage asks for, and what it is told back: the leaf and bark layers, or a shape at its three levels. */
export type TreeAsk = { type: 'layers' } | { type: 'shape'; kind: TreeKind; variant: number; apart?: boolean };
export type TreeNews = { type: 'layers'; layers: FoliageLayers } | { type: 'shape'; shape: string; grown: Grown[]; twigs?: Uint32Array };
type Loaded = Parameters<ReturnType<typeof createForest>['sync']>[0];
interface StageFrame { camera: Camera; loaded: Loaded; tier: keyof typeof LEVEL_AT; key: readonly number[]; now: number; time: number }

/** Where the levels cross while the near two's leaves are leaves: fewer and larger the further off, so they reach further than twigs on cards. */
const LEAFY_AT: typeof LEVEL_AT = { low: [9, 40], med: [16, 70], high: [23, 110] };
/** All the trees of a draw get leaves of their own, or none do. */
function dealCrown(d: Draw, grown: readonly Grown[] | null) {
  if (!crowns.on || !crowns.has(d.shape) || !grown?.[d.level + 3]) return false;
  const { count } = crowns;
  for (let i = 0; i < d.count; i++) if (!crowns.add(d.trees[i], d.shares[i])) { crowns.back(count); return false; }
  return true;
}

/** The forest, its shapes and its meshes, driven once a frame. `grow(message)` asks the worker; `told` hears it. */
export function createTreeStage({ group, webgpu, grow }: { group: Pick<Group, 'add' | 'remove'>; webgpu: boolean; grow: (ask: TreeAsk) => void }) {
  const forest = createForest();
  const shapes = new Map<string, Grown[] | null>(); // shape -> its three grown levels, null while the worker grows it
  const meshes = new Map<string, Mesh>(); // draw key -> mesh
  /** Whether leaves are drawn as leaves on this tier, and the shapes that grew while they were not. */
  let leafy = false;
  const plainly = new Set<string>();
  let painter: PoolPainter | PlainPainter | null = null, looked: { x: number; z: number; seed: number } | null = null, dealt: Draw[] = [];
  grow({ type: 'layers' });

  /** A shape's three levels, asked for the first time one is wanted. */
  function grownOf(shape: string): Grown[] | null {
    if (!shapes.has(shape)) {
      shapes.set(shape, null);
      const [kind, variant] = shape.split('-') as [TreeKind, string];
      grow({ type: 'shape', kind, variant: Number(variant), apart: leafy });
      if (!leafy) plainly.add(shape);
      // A bare tree that is to come into leaf (missions/mend) has its leaves grown before they are asked for.
      if (kind === 'coralbare') grownOf(`coral-${variant}`);
    }
    return shapes.get(shape) ?? null;
  }

  function meshOf(d: Draw, plain: PlainPainter) {
    let mesh = meshes.get(d.key);
    if (mesh) return mesh;
    const grown = grownOf(d.shape)?.[d.level];
    if (!grown) return null;
    mesh = plain.mesh(grown);
    mesh.name = `trees-${d.key}`;
    mesh.frustumCulled = false; // the forest has already asked the view about every tree
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 1 + d.level; // after the land and the near trees first: what they hide is not shaded
    meshes.set(d.key, mesh);
    group.add(mesh);
    return mesh;
  }

  return {
    forest,
    /** A new worker answers: ask it for what the lost one never sent. */
    again() {
      for (const [shape, grown] of shapes) if (!grown) shapes.delete(shape); // each is asked for again as it is next drawn
    },
    told(message: TreeNews) {
      if (message.type === 'layers') {
        painter = treePainter(message.layers, webgpu, (l) => foliageTextures(l, useGameStore.getState().qualityTier));
        if (painter.casts === 'apart') group.add(...painter.meshes);
      }
      else { shapes.set(message.shape, message.grown); crowns.shape(message.shape, message.twigs); }
    },
    frame({ camera, loaded, tier, key, now, time }: StageFrame) {
      leafy = webgpu && drawsPieces && thickOn(tier);
      if (leafy && plainly.size > 0) { // the tier went up: they stand as they are until their twigs are here
        for (const shape of plainly) { const [kind, variant] = shape.split('-') as [TreeKind, string]; grow({ type: 'shape', kind, variant: Number(variant), apart: true }); }
        plainly.clear();
      }
      if (forest.sync(loaded)) looked = null;
      const { x, z } = camera.position, seed = getClimateSeed();
      if ((!looked || looked.seed !== seed || Math.hypot(looked.x - x, looked.z - z) > GREAT_STEP) && greatTreesKnown(seed)) {
        looked = { x, z, seed };
        forest.setGreats(greatTreesAround(seed, x, z, GREAT_SIGHT, useGameStore.getState().worldBlocks), TREE_KIND.great);
      }
      const cast = forest.deal(camera, key, (crowns.on ? LEAFY_AT : LEVEL_AT)[tier], now);
      let grew = false;
      if (dealt.length !== forest.draws.size) dealt = [...forest.draws.values()];
      if (painter?.casts === 'apart') { crowns.begin(camera.position); grew = painter.all(dealt, grownOf, (d) => dealCrown(d, grownOf(d.shape))); crowns.end(); }
      else for (const d of dealt) {
        if (!painter) { if (d.count > 0) grownOf(d.shape); continue; } // grown while the leaves are on their way
        if (d.shadow) continue;
        const had = meshes.has(d.key);
        if (d.count === 0 && !had) continue;
        const mesh = meshOf(d, painter);
        if (!mesh) continue;
        grew ||= !had;
        painter.fill(mesh, d);
      }
      if (painter?.uniforms) {
        painter.uniforms.time.value = time;
        painter.uniforms.tick.value = (painter.uniforms.tick.value + 1) % 64;
      }
      if (cast || grew) markShadowCastersChanged();
    },
    dispose() {
      for (const mesh of meshes.values()) { group.remove(mesh); mesh.geometry.dispose(); }
      meshes.clear();
      if (painter?.casts === 'apart') group.remove(...painter.meshes);
      painter?.dispose();
    },
  };
}

export default function TreeField({ loaded = loadedTrees }: { loaded?: Loaded }) {
  const group = useRef<Group>(null);
  const webgpu = useWebGPUCanvas();
  const invalidate = useThree((s) => s.invalidate);
  const stage = useRef<ReturnType<typeof createTreeStage>>(null);
  const worker = useMemo<{ current: Worker | null }>(() => ({ current: null }), []);
  useEffect(() => {
    // Its script is one file that can fail to come (flaky Wi-Fi, a tab from before a deploy), and the trees are solid
    // whether or not they are drawn: it is started again as a lost chunk is asked for again (ui/panels/lazyPanels.js). An
    // error in one that has answered is one shape's, and costs that shape alone.
    if (!group.current) return undefined;
    let lost = 0, timer = 0;
    const hear = (data: TreeNews) => { if (stage.current !== s) return; s.told(data); invalidate(); };
    const start = () => {
      let came = false;
      const w = (worker.current = new TreeModelsWorker());
      w.onmessage = ({ data }: MessageEvent<TreeNews>) => { came = true; hear(data); };
      w.onerror = () => {
        if (came) return;
        w.terminate();
        if (lost < SLOT_RETRIES) timer = window.setTimeout(() => { start(); stage.current?.again(); }, SLOT_RETRY_MS * 2 ** lost);
        lost += 1;
      };
    };
    start();
    const s = (stage.current = createTreeStage({ group: group.current, webgpu, grow: (m) => {
      if (m.type === 'layers') foliageLayers().then((layers) => hear({ type: 'layers', layers })); else worker.current?.postMessage(m);
    } }));
    return () => { stage.current = null; clearTimeout(timer); worker.current?.terminate(); s.dispose(); };
  }, [worker, webgpu, invalidate]);
  useFrame(({ camera, clock }) => {
    stage.current?.frame({
      camera, loaded, tier: useGameStore.getState().qualityTier, key: skyFrameRef.current.keyDir,
      now: clock.elapsedTime, time: clock.elapsedTime,
    });
  });
  return <group ref={group} name="forest" />;
}
