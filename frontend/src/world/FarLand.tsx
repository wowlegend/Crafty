// FarLand.tsx: the land past the loaded chunks, to FAR_REACH: hills, seas and forests from the generator's own
// height function. A worker (world/farLand.worker.ts) keeps square maps of it round the eye, each twice as coarse as the
// one inside it; this component hands them to the GPU one array a frame, picks the patches in view (world/farPatches.ts)
// and keeps the trees that stand past the chunks (world/farTrees.ts). Nothing here builds a mesh: the vertex shader stands
// one small grid on the maps.
import { cavesShut, shutKey } from './caves/where.ts';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { uniform } from 'three/tsl';
import * as THREE from 'three';
import FarWorker from './farLand.worker.ts?worker';
import { sureWorker } from '../utils/sureWorker.ts';
import type { FromFar, LevelMap, ToFar, TreesTile } from './farLand.worker.ts';
import { getClimateSeed } from './climate.ts';
import { FAR_LEVELS, LEVEL_ARRAYS, followOrigin } from './farLevels.ts';
import { MAX_PATCHES, PATCH_STRIDE, patchGrid, selectPatches, type PlacedMap } from './farPatches.ts';
import { finest, setPlace, setKeyLight, writeCloths, writeCrags, writeLayer, type Card } from './farLandMaps.ts';
import { createFarLandNodeMaterial } from './farLandNodeMaterial.ts';
import { meanwhile } from '../render/stagedDraws.ts';
import { LOADED_MASK_SIZE, buildLoadedMask, loadedChunkSet, loadedChunksVersion, chunkOf } from './loadedChunks.ts';
import { ringSpot } from './ringSpot.ts';
import { HOME_RING } from './hubLayout.ts';
import { editsSince } from './farEdits.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { skyFrameRef } from '../render/mood.js';
import { onGraphicsBack } from '../render/graphicsBack.ts';
import { FarBuilds } from './FarBuildsView.tsx';
import { FarTrees } from './FarTreesView.tsx';
import { createFarRange } from './farRange.ts';
import { wayToCrown } from './crown.ts';
import { thunderOf } from './crownFall.ts';
import { IslebackView } from './IslebackView.tsx';
import { FieldsView } from '../render/FieldsView.tsx';
import { TorrentsView } from '../render/TorrentsView.tsx';
import { IcefallsView } from '../render/IcefallsView.tsx';
import { StandingWave } from '../render/StandingWave.tsx';
import { BirdsView } from './BirdsView.tsx';
import { HerdsView } from './HerdsView.tsx';
import { FireflyWood } from '../render/FireflyWood.tsx';
import { LightStag } from '../render/LightStag.tsx';
import { Wanderer } from '../render/Wanderer.tsx';
import { realDelta } from '../game/worldClock.ts';

type Tier = 'low' | 'med' | 'high';
/** Where the great mountain is heard from: this far on the way to it, so that it comes from its side of the sky. */
const CROWN_VOICE_M = 40;
/** By tier: the grid's stride in cells, and how far single trees stand (all of them, then a thinned share), metres. */
const FAR_TIERS: Readonly<Record<Tier, { step: number; trees: readonly [all: number, thinned: number] }>> = {
  low: { step: 2, trees: [200, 420] },
  med: { step: 2, trees: [420, 1100] },
  high: { step: 1, trees: [720, 1700] },
};

function patchMesh(grid: ReturnType<typeof patchGrid>, material: THREE.Material, name: string) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(grid.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(grid.position.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(new THREE.BufferAttribute(grid.index, 1));
  const held = new Float32Array(MAX_PATCHES * PATCH_STRIDE);
  const patches = new THREE.InstancedBufferAttribute(held, PATCH_STRIDE);
  g.setAttribute('farPatch', patches);
  g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.visible = false;
  return { mesh, patches, held };
}

/** The worker, the maps it has sent and which layer each lies on. */
export interface FarSource {
  worker: Omit<Worker, 'postMessage'> & { postMessage(message: ToFar): void };
  generation: number;
  /** What its land is made of: the seed, the great ring's place and the caves it does without (shutKey); null until the first frame. */
  world: { seed: number; x: number; y: number; z: number; shut: string } | null;
  /** The players' edits the worker has. */
  edits: ReadonlyMap<string, number>;
  /** The maps' corners as last asked for, x and z of each. */
  asked: Float64Array;
  maps: (PlacedMap | null)[];
  layer: number[];
  spare: number;
  inbox: LevelMap[];
  arriving: { map: LevelMap; step: number } | null;
  /** By `${tx}_${tz}`. */
  trees: Map<string, TreesTile>;
  treesVersion: number;
  timings: [what: string, level: number, ms: number][];
}
const NONE: ReadonlyMap<string, number> = new Map();

/** Tells the worker what was cut, dug or put back since it was last told. */
function tellEdits(s: FarSource) {
  const now = useGameStore.getState().worldBlocks;
  if (now === s.edits) return;
  const cells = editsSince(s.edits, now);
  s.edits = now;
  if (cells.length) s.worker.postMessage({ type: 'edits', cells });
}

function createSource() {
  const worker = sureWorker(() => new FarWorker());
  const state: FarSource = {
    worker, generation: 0, world: null, edits: NONE, asked: new Float64Array(FAR_LEVELS * 2).fill(NaN), maps: new Array(FAR_LEVELS).fill(null), layer: Array.from({ length: FAR_LEVELS }, (_, l) => l),
    spare: FAR_LEVELS, inbox: [], arriving: null, trees: new Map(), treesVersion: 0, timings: [],
  };
  worker.onmessage = ({ data }: MessageEvent<FromFar>) => {
    if (data.type === 'textures') { writeCloths(data); return; }
    if (data.type === 'crags') { writeCrags(data.crags); return; }
    if (data.generation !== state.generation) return;
    state.timings.push([data.type, data.type === 'level' ? data.level : 0, data.ms]);
    if (state.timings.length > 64) state.timings.shift();
    if (data.type === 'level') state.inbox.push(data);
    else { state.trees.set(`${data.tx}_${data.tz}`, data); state.treesVersion += 1; }
  };
  state.worker.postMessage({ type: 'textures' });
  return state;
}

/** Move one array of an arriving map to the GPU; the map takes its place when its last one is there. */
function takeMap(s: FarSource, card: Card): boolean {
  if (!s.arriving) {
    // Only the newest of a level's maps is worth taking.
    const next = s.inbox.shift();
    if (!next) return false;
    if (s.inbox.some((m) => m.level === next.level)) return takeMap(s, card);
    s.arriving = { map: next, step: 0 };
  }
  const { arriving } = s, { map } = arriving;
  // The first maps arrive under a loading screen: take them whole.
  const all = s.maps[map.level] === null;
  do {
    const name = LEVEL_ARRAYS[arriving.step];
    writeLayer(card, name, s.spare, map[name]);
    arriving.step += 1;
  } while (all && arriving.step < LEVEL_ARRAYS.length);
  if (arriving.step === LEVEL_ARRAYS.length) {
    const old = s.layer[map.level];
    s.layer[map.level] = s.spare;
    s.spare = old;
    s.maps[map.level] = { ox: map.ox, oz: map.oz, bounds: map.bounds };
    setPlace(map.level, map.ox, map.oz, s.layer[map.level]);
    s.arriving = null;
  }
  return true;
}

/** Has the maps' corners go with an eye at (x, z). Whether any did. */
function follow(corners: Float64Array, x: number, z: number) {
  let moved = false;
  for (let i = 0; i < corners.length; i++) {
    const to = followOrigin(corners[i], i & 1 ? z : x, i >> 1);
    if (to !== corners[i]) { corners[i] = to; moved = true; }
  }
  return moved;
}

const _view = new THREE.Matrix4();
const _wide = new THREE.Matrix4();
const WIDER = 0.8;
const KINDS = ['edge', 'open'] as const;
const _frustum = new THREE.Frustum();

/** The tier a render distance belongs to (render/quality.ts TIERS), which is what the far field's slot is handed. */
const tierOf = (renderDistance: number): Tier => (renderDistance >= 4 ? 'high' : renderDistance === 3 ? 'med' : 'low');

export function FarLand({ renderDistance }: { renderDistance: number }) {
  const camera = useThree((st) => st.camera), card = useThree((st) => st.gl) as unknown as Card; // the one renderer this is mounted under
  const { step, trees } = FAR_TIERS[tierOf(renderDistance)];
  const source = useMemo(createSource, []);
  const cut = useMemo(() => {
    const data = new Uint8Array(LOADED_MASK_SIZE * LOADED_MASK_SIZE);
    const tex = new THREE.DataTexture(data, LOADED_MASK_SIZE, LOADED_MASK_SIZE, THREE.RedFormat, THREE.UnsignedByteType);
    tex.needsUpdate = true;
    return { data, tex, origin: new THREE.Vector2(), version: -1, cx: 0, cz: 0, mask: { data, originX: 0, originZ: 0, size: LOADED_MASK_SIZE } };
  }, []);
  const forest = useMemo(() => uniform(new THREE.Vector2()), []);
  const draws = useMemo(() => {
    // Out in the open the edge's program finds nothing to cut away.
    const edge = createFarLandNodeMaterial({ step, forest, cut });
    return { edge: patchMesh(patchGrid(1), edge, 'far-land-edge'), open: patchMesh(patchGrid(step), meanwhile(createFarLandNodeMaterial({ step, forest }), edge), 'far-land') };
  }, [step, forest, cut]);
  const range = useMemo(createFarRange, []);
  useEffect(() => () => range.dispose(), [range]);
  /** What the patches were last picked for. */
  const seen = useRef<{ camera: THREE.Matrix4; projection: THREE.Matrix4; draws: typeof draws | null }>({ camera: new THREE.Matrix4(), projection: new THREE.Matrix4(), draws: null });

  useEffect(() => () => { for (const d of Object.values(draws)) { d.mesh.geometry.dispose(); d.mesh.material.dispose(); } }, [draws]);
  useEffect(() => () => { source.worker.terminate(); cut.tex.dispose(); }, [source, cut]);
  // The maps went with the card. There is no far land until the worker's come.
  useEffect(() => onGraphicsBack(() => {
    source.maps.fill(null); source.inbox.length = 0; source.arriving = null;
    finest.value = FAR_LEVELS;
    seen.current.draws = null;
    source.worker.postMessage({ type: 'again' });
  }), [source]);

  useFrame((_, frameDelta) => {
    range.follow(camera.position, realDelta(frameDelta));
    const blow = thunderOf();
    if (blow) {
      const g = useGameStore.getState(), way = wayToCrown(blow.piece), from = camera.position.toArray().map((v, i) => v + way[i]! * CROWN_VOICE_M) as [number, number, number];
      g.playSpatialSound?.('thunder', from, 0.6, CROWN_VOICE_M, false);
      g.playSpatialSound?.('stoneRoll', from, 0.45, CROWN_VOICE_M, false);
      g.triggerCameraShake?.(1.2 * blow.force);
    }
    const s = source, { x, z } = camera.position;
    forest.value.set(trees[0] * 0.62, trees[0] * 1.02);
    setKeyLight(skyFrameRef.current.keyDir);

    const seed = getClimateSeed(), shut = shutKey(), { world: w } = s;
    if (!w || w.seed !== seed || w.shut !== shut || w.x !== HOME_RING.x || w.y !== HOME_RING.y || w.z !== HOME_RING.z) {
      s.world = { seed, x: HOME_RING.x, y: HOME_RING.y, z: HOME_RING.z, shut }; s.generation += 1; s.asked.fill(NaN);
      s.maps.fill(null); s.inbox.length = 0; s.arriving = null; s.trees.clear(); s.treesVersion += 1;
      s.worker.postMessage({ type: 'seed', seed, ring: ringSpot(), shut: cavesShut(), generation: s.generation });
      s.edits = NONE;
      tellEdits(s);
    }
    if (follow(s.asked, x, z)) s.worker.postMessage({ type: 'place', corners: s.asked.slice() });

    let changed = takeMap(s, card);
    const cx = chunkOf(x), cz = chunkOf(z), version = loadedChunksVersion();
    if (cut.version !== version || cut.cx !== cx || cut.cz !== cz) {
      cut.version = version; cut.cx = cx; cut.cz = cz;
      tellEdits(s); // a chunk that goes is seen from afar from now on
      cut.mask = buildLoadedMask(loadedChunkSet(), cx, cz, LOADED_MASK_SIZE, cut.data);
      cut.origin.set(cut.mask.originX, cut.mask.originZ);
      cut.tex.needsUpdate = true;
      changed = true;
    }
    const last = seen.current;
    camera.updateMatrixWorld();
    if (!changed && last.draws === draws && last.camera.equals(camera.matrixWorld) && last.projection.equals(camera.projectionMatrix)) return;
    last.camera.copy(camera.matrixWorld); last.projection.copy(camera.projectionMatrix); last.draws = draws;
    // A wider view than the camera's: the player may still turn it this frame, after this runs.
    _wide.copy(camera.projectionMatrix);
    _wide.elements[0] *= WIDER; _wide.elements[5] *= WIDER;
    _frustum.setFromProjectionMatrix(_view.multiplyMatrices(_wide, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    const count = selectPatches({
      x, z, planes: _frustum.planes, maps: s.maps, mask: cut.mask, edge: draws.edge.held, open: draws.open.held,
    });
    let lowest = FAR_LEVELS;
    while (lowest > 0 && s.maps[lowest - 1]) lowest -= 1;
    finest.value = lowest;
    for (const name of KINDS) {
      const d = draws[name];
      d.mesh.geometry.instanceCount = count[name];
      d.mesh.visible = count[name] > 0;
      d.patches.clearUpdateRanges();
      d.patches.addUpdateRange(0, count[name] * PATCH_STRIDE);
      d.patches.needsUpdate = true;
    }
  });

  return (
    <>
      <primitive object={range.mesh} />
      <IslebackView />
      <TorrentsView />
      <FieldsView tier={tierOf(renderDistance)} />
      <IcefallsView />
      <StandingWave tier={tierOf(renderDistance)} />
      <BirdsView />
      <HerdsView />
      <FireflyWood />
      <LightStag />
      <Wanderer />
      <primitive object={draws.open.mesh} />
      <primitive object={draws.edge.mesh} />
      <FarTrees source={source} reach={trees} cut={cut} />
      <FarBuilds />
    </>
  );
}
