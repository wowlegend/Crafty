// The world's trees, drawn (render/trees): the forest deals the standing trees to near, mid and far draws each frame, and
// this mounts a mesh for each draw as its shape first comes into the world. A worker grows the shapes and unpacks
// their textures. This module is one lazy chunk, mounted once the world streams.
import { useEffect, useMemo, useRef } from 'react';
import type { Camera, Group } from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import TreeModelsWorker from './trees/treeModels.worker.ts?worker';
import { createForest, LEVEL_AT, type Draw, type TreeKind } from './trees/forest.ts';
import { treePainter, type TreePainter } from './trees/treePainter.ts';
import { LEAFLESS, type Grown } from './trees/treeGeometry.ts';
import type { TreePart } from './trees/cutTree.ts';
import { createFelling, type Around } from './trees/felling.ts';
import { GameMethods } from '../GameMethods.ts';
import { worldDelta } from '../game/worldClock.ts';
import { OFF_SEAM } from '../world/groundIndex.ts';
import { BLOCK_ID } from '../world/blockIds.ts';
import { foliageLayers, foliageTextures, type FoliageLayers } from './trees/foliage.ts';
import { TREE_KIND } from '../world/treeKinds.ts';
import { loadedTrees } from '../world/loadedTrees.ts';
import { landStands, loadedChunksVersion } from '../world/loadedChunks.ts';
import { beyondTrees } from '../world/beyondTrees.ts';
import { getClimateSeed } from '../world/climate.ts';
import { ruinsHere, type RuinKind } from './trees/ruinsHere.ts';
import { carriedTrees } from './trees/carriedTrees.ts';
import { greatTreesAround, greatTreesKnown } from './trees/greatTrees.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { skyFrameRef } from './mood.ts';
import { markShadowCastersChanged } from './shadowSchedule.ts';
import { crowns, thickOn } from './sward/crowns.ts';
import { SLOT_RETRIES, SLOT_RETRY_MS } from '../utils/late.ts';

/** How far off a great tree is drawn, metres, and how far the player walks before they are looked for again. */
/** How far a body bends a sapling out of its way, against an axe's blow on a trunk. */
const BRUSHED = 7;
const GREAT_SIGHT = 1100;
const GREAT_STEP = 48;
const NO_TREES = new Float32Array(0);

/** What the stage asks for, and what it is told back: the leaf and bark layers, or a shape at one level, `from` that one on. */
export type TreeAsk = { type: 'layers' } | { type: 'shape'; kind: TreeKind | RuinKind; variant: number; level?: number; part?: TreePart };
export type TreeNews = { type: 'layers'; layers: FoliageLayers } | { type: 'shape'; shape: string; from: number; grown: readonly Grown[]; twigs?: Uint32Array };
type Loaded = Parameters<ReturnType<typeof createForest>['sync']>[0];
interface StageFrame { camera: Camera; loaded: Loaded; tier: keyof typeof LEVEL_AT; key: readonly number[]; now: number; time: number; /** Seconds of the world's own time since the last frame. */ dt?: number }

/** Where the levels cross while the near two's leaves are leaves: fewer and larger the further off, so they reach further than twigs on cards. */
const LEAFY_AT: typeof LEVEL_AT = { low: [9, 40], med: [16, 70], high: [23, 110] };
/** All the trees of a draw get leaves of their own, or none do. */
function dealCrown(d: Draw) {
  if (!crowns.has(d.shape)) return false;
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
export function createTreeStage({ group, grow }: { group: Pick<Group, 'add' | 'remove'>; grow: (ask: TreeAsk) => void }) {
  const forest = createForest();
  /** `${shape}-${level}`: what has grown and waits to be drawn. What the painter has taken lies in its pool and nowhere else in the page: all the levels of all that a
   *  player had met lay here too, 30 MB of them after a walk, and two thirds were never drawn. */
  const shapes = new Map<string, Grown | 'grows' | 'taken'>();
  /** The shapes of which there is something to draw, and those asked for without their leaves: true once that is here. */
  const here = new Set<string>(), leafless = new Map<string, boolean>();
  /** Whether leaves are drawn as leaves on this tier. */
  let leafy = false;
  let painter: TreePainter | null = null, looked: { x: number; z: number; seed: number } | null = null, ruins = -1, carried = -1, beyond = '', dealt: Draw[] = [];
  grow({ type: 'layers' });

  /** Asks the worker for a level of a shape, once. A part of a felled tree comes with all the levels it has. */
  function want(shape: string, level: number) {
    if (shapes.has(`${shape}-${level}`)) return;
    const [kind, variant, part] = shape.split('-') as [TreeKind | RuinKind, string, TreePart?];
    for (const l of part === 'stump' ? [0, 1, 2] : level === LEAFLESS ? [level, level + 1] : [level]) shapes.set(`${shape}-${l}`, 'grows');
    grow({ type: 'shape', kind, variant: Number(variant), ...(part ? { part } : { level }) });
    // A bare tree that is to come into leaf (missions/mend) has its leaves grown before they are asked for.
    if (kind === 'coralbare') want(`coral-${variant}`, level);
  }
  function take(shape: string, level: number, ask: boolean) {
    const key = `${shape}-${level}`, grown = shapes.get(key);
    if (typeof grown === 'object') { shapes.set(key, 'taken'); return grown; }
    if (ask) want(shape, level);
    return null;
  }
  /** Which level a draw is drawn from. Where leaves are drawn as leaves that is its shape without them, and nothing else is grown for it; with its leaves on cards it stands
   *  until they can be, and when it has no twigs or finds no place. */
  function levelOf(d: Draw) {
    if (!leafy || d.shadow || d.level > 1 || d.shape.endsWith('-stump')) return d.level;
    if (!leafless.has(d.shape)) { leafless.set(d.shape, false); want(d.shape, LEAFLESS); }
    if (!crowns.on) return d.level;
    return !leafless.get(d.shape) || dealCrown(d) ? d.level + LEAFLESS : d.level;
  }

  const felling = createFelling({
    // The painter takes none of these for good: each tree that falls is drawn from them.
    grownOf: (shape) => { want(shape, 0); const grown = shapes.get(`${shape}-0`); return typeof grown === 'object' ? grown : null; },
    around,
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
    /** Somebody pushes past the sapling at (x, z): it bends out of their way and swings back. */
    brush(x: number, z: number, dx: number, dz: number) {
      const tree = forest.at(x, z);
      if (tree) forest.strike(tree, dx * BRUSHED, dz * BRUSHED, clock);
    },
    /** A new worker answers: ask it for what the lost one never sent. */
    again() {
      for (const [key, grown] of shapes) if (grown === 'grows') shapes.delete(key); // each is asked for again as it is next drawn
      for (const [shape, came] of leafless) if (!came) leafless.delete(shape);
    },
    told(message: TreeNews) {
      if (message.type === 'layers') {
        painter = treePainter(foliageTextures(message.layers, useGameStore.getState().qualityTier));
        group.add(...painter.meshes);
      }
      else {
        const { shape, from, grown, twigs } = message;
        grown.forEach((g, i) => { if (shapes.get(`${shape}-${from + i}`) !== 'taken') shapes.set(`${shape}-${from + i}`, g); });
        if (from < LEAFLESS) here.add(shape); else leafless.set(shape, true);
        if (twigs) crowns.shape(shape, twigs);
      }
    },
    frame({ camera, loaded, tier, key, now, time, dt = 0 }: StageFrame) {
      clock = now;
      leafy = crowns.due && thickOn(tier);
      if (forest.sync(loaded)) looked = null;
      const { x, z } = camera.position, seed = getClimateSeed();
      if ((!looked || looked.seed !== seed || Math.hypot(looked.x - x, looked.z - z) > GREAT_STEP) && greatTreesKnown(seed, x, z, GREAT_SIGHT)) {
        looked = { x, z, seed };
        forest.setGreats(greatTreesAround(seed, x, z, GREAT_SIGHT, useGameStore.getState().worldBlocks), TREE_KIND.great);
      }
      if (ruins !== ruinsHere.version) { ruins = ruinsHere.version; forest.setRuins(ruinsHere.list); }
      // Those on a beast's back, once all their shapes are here.
      const { wanted } = carriedTrees, list = wanted && painter ? carriedTrees.list : [];
      if (list.length && !carriedTrees.drawn) { let all = true; for (const { shape } of list) if (!here.has(shape)) { want(shape, 2); want(shape, 1); all = false; } carriedTrees.drawn = all; }
      if (!list.length) carriedTrees.drawn = false;
      const stand = carriedTrees.drawn ? carriedTrees.version : -1;
      if (carried !== stand) { carried = stand; forest.setCarried(stand < 0 ? [] : list); }
      if (stand >= 0) { carriedTrees.step?.(now, dt); forest.carry(carriedTrees.at); }
      // Real trees past the chunks, once there are leaves for them and until the tier asks for none.
      const reach = painter ? beyondTrees.reach : 0, asked = `${beyondTrees.version} ${loadedChunksVersion()} ${reach}`;
      if (beyond !== asked) { beyond = asked; forest.setBeyond(reach ? beyondTrees.list : NO_TREES, reach, landStands); beyondTrees.drawn = reach; }
      const cast = forest.deal(camera, key, (crowns.on ? LEAFY_AT : LEVEL_AT)[tier], now);
      let grew = false;
      if (dealt.length !== forest.draws.size) dealt = [...forest.draws.values()];
      if (painter) {
        crowns.begin(camera.position, crowns.on ? dealt : [], forest.planes);
        grew = painter.all(dealt, take, levelOf);
        for (const { shape } of ruinsHere.list) if (here.has(shape)) ruinsHere.drawn.add(shape); else want(shape, 2);
        painter.uniforms.time.value = time;
        painter.uniforms.tick.value = (painter.uniforms.tick.value + 1) % 64;
      } else for (const d of dealt) if (d.count > 0) want(d.shape, d.level); // grown while the leaves are on their way
      if (felling.step(dt) || cast || grew) markShadowCastersChanged();
    },
    dispose() {
      ruinsHere.drawn.clear();
      carriedTrees.drawn = false;
      beyondTrees.drawn = 0;
      felling.dispose();
      if (!painter) return;
      group.remove(...painter.meshes);
      painter.dispose();
    },
  };
}

export default function TreeField({ loaded = loadedTrees }: { loaded?: Loaded }) {
  const group = useRef<Group>(null);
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
    const s = (stage.current = createTreeStage({ group: group.current, grow: (m) => {
      if (m.type === 'layers') foliageLayers().then((layers) => hear({ type: 'layers', layers })); else worker.current?.postMessage(m);
    } }));
    const door = { strike: s.strike, brush: s.brush, fell: s.felling.fell };
    GameMethods.trees = door;
    return () => { if (GameMethods.trees === door) delete GameMethods.trees; stage.current = null; clearTimeout(timer); worker.current?.terminate(); s.dispose(); };
  }, [worker, invalidate]);
  useFrame(({ camera, clock }, delta) => {
    stage.current?.frame({
      camera, loaded, tier: useGameStore.getState().qualityTier, key: skyFrameRef.current.keyDir,
      now: clock.elapsedTime, time: clock.elapsedTime, dt: worldDelta(delta),
    });
  });
  return <group ref={group} name="forest" />;
}
