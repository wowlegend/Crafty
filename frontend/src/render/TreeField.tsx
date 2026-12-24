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
import type { TreePart } from './trees/cutTree.ts';
import { createFelling, type Around } from './trees/felling.ts';
import { GameMethods } from '../GameMethods.ts';
import { worldDelta } from '../game/worldClock.ts';
import { OFF_SEAM } from '../world/groundIndex.ts';
import { BLOCK_ID } from '../world/blockIds.ts';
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
export type TreeAsk = { type: 'layers' } | { type: 'shape'; kind: TreeKind; variant: number; apart?: boolean; part?: TreePart };
export type TreeNews = { type: 'layers'; layers: FoliageLayers } | { type: 'shape'; shape: string; grown: Grown[]; twigs?: Uint32Array };
type Loaded = Parameters<ReturnType<typeof createForest>['sync']>[0];
interface StageFrame { camera: Camera; loaded: Loaded; tier: keyof typeof LEVEL_AT; key: readonly number[]; now: number; time: number; /** Seconds of the world's own time since the last frame. */ dt?: number }

/** Where the levels cross while the near two's leaves are leaves: fewer and larger the further off, so they reach further than twigs on cards. */
const LEAFY_AT: typeof LEVEL_AT = { low: [9, 40], med: [16, 70], high: [23, 110] };
/** All the trees of a draw get leaves of their own, or none do. */
function dealCrown(d: Draw, grown: readonly Grown[] | null) {
  if (!crowns.on || !crowns.has(d.shape) || !grown?.[d.level + 3]) return false;
  const { count } = crowns;
  for (let i = 0; i < d.count; i++) if (!crowns.add(d.trees[i], d.shares[i])) { crowns.back(count); return false; }
  return true;
}

/** What a falling tree does to the game around it. */
const around: Around = {
  ground: (x, z) => useGameStore.getState().getMobGroundLevel?.(x - OFF_SEAM, z - OFF_SEAM, true) ?? null,
  crack(at, big) {
    const s = useGameStore.getState();
    s.playSpatialSound?.('crustCrack', [at.x, at.y, at.z], 1.25 - big * 0.2, 40);
    GameMethods.scatter?.breakUp(BLOCK_ID.wood, '#dcb57c', at.x - 0.5, at.y - 0.5, at.z - 0.5, 1);
  },
  land(a, b, big, colour, mine) {
    const s = useGameStore.getState(), me = s.playerRigidBodyRef?.current?.translation() ?? a, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, mz = (a.z + b.z) / 2;
    s.playSpatialSound?.('slam', [mx, my, mz], 1.05 - big * 0.12, 60);
    s.playSpatialSound?.('blockBreak:leaves', [b.x, b.y, b.z], 0.7, 40);
    s.triggerCameraShake?.(Math.min(1.6, big * 1.1) / (1 + Math.hypot(me.x - mx, me.z - mz) / 9), 0, 0);
    for (let i = 0; i < 6; i++) {
      const k = i / 5, x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k, y = around.ground(x, z) ?? a.y;
      GameMethods.scatter?.dust(x, y, z, '#b7a684', 0.5 + 0.3 * big, 5, 0.4);
      if (i > 2) GameMethods.scatter?.breakUp(BLOCK_ID.leaves, colour, x - 0.5, y + 0.3, z - 0.5, 0.7);
    }
    // Whoever stood under it had the tree come down on them.
    if (!mine) return;
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    for (const mob of GameMethods.checkMobsInMeleeCone?.(a, { x: (b.x - a.x) / l, y: 0, z: (b.z - a.z) / l }, l + 1, 0.28) ?? []) if (mob.id !== undefined) GameMethods.damageMob?.(mob.id, 40 * big, 'physical', 'player');
  },
  shed(at, wide, colour) {
    for (let i = 0; i < 7; i++) { const a = i * 2.4, r = wide * 0.5 * Math.sqrt(i / 7); GameMethods.scatter?.breakUp(BLOCK_ID.leaves, colour, at.x + Math.cos(a) * r - 0.5, at.y + 0.4, at.z + Math.sin(a) * r - 0.5, 1); }
    useGameStore.getState().playSpatialSound?.('blockBreak:wood', [at.x, at.y, at.z], 0.8, 30);
  },
  taker: () => { const p = useGameStore.getState().playerRigidBodyRef?.current?.translation(); return p ? { x: p.x, y: p.y - 0.2, z: p.z } : null; },
  taken: () => { const s = useGameStore.getState(), p = around.taker(); if (p) s.playSpatialSound?.('pickup', [p.x, p.y, p.z], 0.85); },
};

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

  /** Asks the worker for a shape: a whole tree with its twigs told apart where leaves are drawn as leaves, or a part of a felled one. */
  function ask(shape: string) {
    const [kind, variant, part] = shape.split('-') as [TreeKind, string, TreePart?];
    grow({ type: 'shape', kind, variant: Number(variant), ...(part ? { part } : { apart: leafy }) });
    if (!part && !leafy) plainly.add(shape);
    return [kind, variant] as const;
  }

  /** A shape's three levels, asked for the first time one is wanted. */
  function grownOf(shape: string): Grown[] | null {
    if (!shapes.has(shape)) {
      shapes.set(shape, null);
      const [kind, variant] = ask(shape);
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

  const felling = createFelling({
    grownOf, around,
    one: (grown, tree) => painter?.one(grown, tree) ?? null,
    add: (mesh) => group.add(mesh), remove: (mesh) => group.remove(mesh),
  });
  let clock = 0;

  return {
    forest, felling,
    /** A blow on the tree at (x, z), driving it along (dx, dz): it gives, and what it will fall into is grown. */
    strike(x: number, z: number, dx: number, dz: number) {
      const tree = forest.at(x, z);
      if (tree) { forest.strike(tree, dx, dz, clock); felling.ready(tree); }
    },
    /** A new worker answers: ask it for what the lost one never sent. */
    again() {
      for (const [shape, grown] of shapes) if (!grown) shapes.delete(shape); // each is asked for again as it is next drawn
    },
    told(message: TreeNews) {
      if (message.type === 'layers') {
        painter = treePainter(message.layers, webgpu, (l) => foliageTextures(l, useGameStore.getState().qualityTier));
        if (painter.casts === 'apart') group.add(...painter.meshes);
      }
      else { shapes.set(message.shape, message.grown); if (message.twigs) crowns.shape(message.shape, message.twigs); }
    },
    frame({ camera, loaded, tier, key, now, time, dt = 0 }: StageFrame) {
      clock = now;
      leafy = webgpu && drawsPieces && crowns.due && thickOn(tier);
      if (leafy && plainly.size > 0) { // the tier went up, or it is time for them: they stand as they are until their twigs are here
        const waiting = [...plainly];
        plainly.clear();
        waiting.forEach(ask);
      }
      if (forest.sync(loaded)) looked = null;
      const { x, z } = camera.position, seed = getClimateSeed();
      if ((!looked || looked.seed !== seed || Math.hypot(looked.x - x, looked.z - z) > GREAT_STEP) && greatTreesKnown(seed, x, z, GREAT_SIGHT)) {
        looked = { x, z, seed };
        forest.setGreats(greatTreesAround(seed, x, z, GREAT_SIGHT, useGameStore.getState().worldBlocks), TREE_KIND.great);
      }
      const cast = forest.deal(camera, key, (crowns.on ? LEAFY_AT : LEVEL_AT)[tier], now);
      let grew = false;
      if (dealt.length !== forest.draws.size) dealt = [...forest.draws.values()];
      if (painter?.casts === 'apart') { crowns.begin(camera.position, crowns.on ? dealt : [], forest.planes); grew = painter.all(dealt, grownOf, (d) => dealCrown(d, grownOf(d.shape))); }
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
      if (felling.step(dt) || cast || grew) markShadowCastersChanged();
    },
    dispose() {
      felling.dispose();
      for (const mesh of meshes.values()) { group.remove(mesh); mesh.geometry.dispose(); mesh.dispose(); }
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
    // whether or not they are drawn: it is started again until it comes. An error in one that has answered is one shape's,
    // and costs that shape alone.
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
        timer = window.setTimeout(() => { start(); stage.current?.again(); }, SLOT_RETRY_MS * 2 ** Math.min(lost, SLOT_RETRIES - 1));
        lost += 1;
      };
    };
    start();
    const s = (stage.current = createTreeStage({ group: group.current, webgpu, grow: (m) => {
      if (m.type === 'layers') foliageLayers().then((layers) => hear({ type: 'layers', layers })); else worker.current?.postMessage(m);
    } }));
    const door = { strike: s.strike, fell: s.felling.fell };
    GameMethods.trees = door;
    return () => { if (GameMethods.trees === door) delete GameMethods.trees; stage.current = null; clearTimeout(timer); worker.current?.terminate(); s.dispose(); };
  }, [worker, webgpu, invalidate]);
  useFrame(({ camera, clock }, delta) => {
    stage.current?.frame({
      camera, loaded, tier: useGameStore.getState().qualityTier, key: skyFrameRef.current.keyDir,
      now: clock.elapsedTime, time: clock.elapsedTime, dt: worldDelta(delta),
    });
  });
  return <group ref={group} name="forest" />;
}
