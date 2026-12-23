// FarLand.jsx: the land past the loaded chunks under WebGPU, to FAR_REACH: hills, seas and forests from the generator's own
// height function. A worker (world/farLand.worker.js) keeps square maps of it round the eye, each twice as coarse as the
// one inside it; this component hands them to the GPU one array a frame, picks the patches in view (world/farPatches.js)
// and keeps the trees that stand past the chunks (world/farTrees.js). Nothing here builds a mesh: the vertex shader stands
// one small grid on the maps. The WebGL renderer draws the plainer rings instead (world/FarFieldView.jsx).
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { uniform } from 'three/tsl';
import * as THREE from 'three';
import FarWorker from './farLand.worker.js?worker';
import { getClimateSeed } from './climate.js';
import { ringSpot } from './ringSpot.ts';
import { FAR_LEVELS, LEVEL_ARRAYS, levelOrigin } from './farLevels.js';
import { MAX_PATCHES, PATCH_STRIDE, patchGrid, selectPatches } from './farPatches.js';
import { finest, setPlace, setKeyLight, writeCloths, writeLayer } from './farLandMaps.js';
import { createFarLandNodeMaterial } from './farLandNodeMaterial.js';
import { LOADED_MASK_SIZE, buildLoadedMask, loadedChunkSet, loadedChunksVersion, chunkOf } from './loadedChunks.js';
import { skyFrameRef } from '../render/mood.js';
import { FarTrees } from './FarTreesView.jsx';

/** By tier: the grid's stride in cells, and how far single trees stand (all of them, then a thinned share), metres. */
export const FAR_TIERS = Object.freeze({
  low: { step: 2, trees: [200, 420] },
  med: { step: 2, trees: [420, 1100] },
  high: { step: 1, trees: [720, 1700] },
});

function patchMesh(grid, material, name) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(grid.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(grid.position.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(new THREE.BufferAttribute(grid.index, 1));
  const patches = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PATCHES * PATCH_STRIDE), PATCH_STRIDE);
  g.setAttribute('farPatch', patches);
  g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.visible = false;
  return { mesh, patches };
}

/** The worker, the maps it has sent and which layer each lies on. */
function createSource() {
  const worker = new FarWorker();
  const state = {
    worker, generation: 0, seed: null, asked: '', maps: new Array(FAR_LEVELS).fill(null), layer: Array.from({ length: FAR_LEVELS }, (_, l) => l),
    spare: FAR_LEVELS, inbox: [], arriving: null, trees: new Map(), treesVersion: 0, timings: [],
  };
  worker.onmessage = ({ data }) => {
    if (data.type === 'textures') { writeCloths(data); return; }
    if (data.generation !== state.generation) return;
    state.timings.push([data.type, data.level ?? 0, data.ms]);
    if (state.timings.length > 64) state.timings.shift();
    if (data.type === 'level') state.inbox.push(data);
    else if (data.type === 'trees') { state.trees.set(`${data.tx}_${data.tz}`, data); state.treesVersion += 1; }
  };
  worker.postMessage({ type: 'textures' });
  return state;
}

/** Move one array of an arriving map to the GPU; the map takes its place when its last one is there. */
function takeMap(s) {
  if (!s.arriving) {
    if (!s.inbox.length) return false;
    // Only the newest of a level's maps is worth taking.
    const next = s.inbox.shift();
    if (s.inbox.some((m) => m.level === next.level)) return takeMap(s);
    s.arriving = { map: next, step: 0 };
  }
  const { map } = s.arriving;
  // The first maps arrive under a loading screen: take them whole.
  const all = s.maps[map.level] === null;
  do {
    const name = LEVEL_ARRAYS[s.arriving.step];
    writeLayer(name, s.spare, map[name]);
    map[name] = null;
    s.arriving.step += 1;
  } while (all && s.arriving.step < LEVEL_ARRAYS.length);
  if (s.arriving.step === LEVEL_ARRAYS.length) {
    const old = s.layer[map.level];
    s.layer[map.level] = s.spare;
    s.spare = old;
    s.maps[map.level] = { ox: map.ox, oz: map.oz, bounds: map.bounds };
    setPlace(map.level, map.ox, map.oz, s.layer[map.level]);
    s.arriving = null;
  }
  return true;
}

const _view = new THREE.Matrix4();
const _wide = new THREE.Matrix4();
const WIDER = 0.8;
const _frustum = new THREE.Frustum();

/** The tier a render distance belongs to (render/quality.js TIERS), which is what the far field's slot is handed. */
const tierOf = (renderDistance) => (renderDistance >= 4 ? 'high' : renderDistance === 3 ? 'med' : 'low');

export function FarLand({ renderDistance }) {
  const camera = useThree((st) => st.camera);
  const { step, trees } = FAR_TIERS[tierOf(renderDistance)];
  const source = useMemo(createSource, []);
  const cut = useMemo(() => {
    const data = new Uint8Array(LOADED_MASK_SIZE * LOADED_MASK_SIZE);
    const tex = new THREE.DataTexture(data, LOADED_MASK_SIZE, LOADED_MASK_SIZE, THREE.RedFormat, THREE.UnsignedByteType);
    tex.needsUpdate = true;
    return { data, tex, origin: new THREE.Vector2(), of: '', mask: { data, originX: 0, originZ: 0, size: LOADED_MASK_SIZE } };
  }, []);
  const forest = useMemo(() => uniform(new THREE.Vector2()), []);
  const draws = useMemo(() => {
    const grid = patchGrid(step);
    return {
      edge: patchMesh(grid, createFarLandNodeMaterial({ step, forest, cut }), 'far-land-edge'),
      open: patchMesh(grid, createFarLandNodeMaterial({ step, forest }), 'far-land'),
    };
  }, [step, forest, cut]);
  const seen = useRef({ camera: new THREE.Matrix4(), projection: new THREE.Matrix4() });

  useEffect(() => () => { for (const d of Object.values(draws)) { d.mesh.geometry.dispose(); d.mesh.material.dispose(); } }, [draws]);
  useEffect(() => () => { source.worker.terminate(); cut.tex.dispose(); }, [source, cut]);

  useFrame(() => {
    const s = source, { x, z } = camera.position;
    forest.value.set(trees[0] * 0.62, trees[0] * 1.02);
    setKeyLight(skyFrameRef.current.keyDir);

    const seed = getClimateSeed(), ring = ringSpot(), world = `${seed},${ring}`;
    if (s.world !== world) {
      s.world = world; s.generation += 1; s.asked = '';
      s.maps.fill(null); s.inbox.length = 0; s.arriving = null; s.trees.clear(); s.treesVersion += 1;
      s.worker.postMessage({ type: 'seed', seed, ring, generation: s.generation });
    }
    const want = Array.from({ length: FAR_LEVELS }, (_, l) => `${levelOrigin(x, l)},${levelOrigin(z, l)}`).join(' ');
    if (s.asked !== want) { s.asked = want; s.worker.postMessage({ type: 'place', x, z }); }

    let changed = takeMap(s);
    const cx = chunkOf(x), cz = chunkOf(z), of = `${loadedChunksVersion()},${cx},${cz}`;
    if (cut.of !== of) {
      cut.of = of;
      cut.mask = buildLoadedMask(loadedChunkSet(), cx, cz, LOADED_MASK_SIZE, cut.data);
      cut.origin.set(cut.mask.originX, cut.mask.originZ);
      cut.tex.needsUpdate = true;
      changed = true;
    }
    const last = seen.current;
    camera.updateMatrixWorld();
    if (!changed && last.camera.equals(camera.matrixWorld) && last.projection.equals(camera.projectionMatrix)) return;
    last.camera.copy(camera.matrixWorld); last.projection.copy(camera.projectionMatrix);
    // A wider view than the camera's: the player may still turn it this frame, after this runs.
    _wide.copy(camera.projectionMatrix);
    _wide.elements[0] *= WIDER; _wide.elements[5] *= WIDER;
    _frustum.setFromProjectionMatrix(_view.multiplyMatrices(_wide, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    const count = selectPatches({
      x, z, planes: _frustum.planes, maps: s.maps, mask: cut.mask, edge: draws.edge.patches.array, open: draws.open.patches.array,
    });
    let lowest = FAR_LEVELS;
    while (lowest > 0 && s.maps[lowest - 1]) lowest -= 1;
    finest.value = lowest;
    for (const [name, d] of Object.entries(draws)) {
      d.mesh.geometry.instanceCount = count[name];
      d.mesh.visible = count[name] > 0;
      d.patches.clearUpdateRanges();
      d.patches.addUpdateRange(0, count[name] * PATCH_STRIDE);
      d.patches.needsUpdate = true;
    }
  });

  return (
    <>
      <primitive object={draws.open.mesh} />
      <primitive object={draws.edge.mesh} />
      <FarTrees source={source} reach={trees} cut={cut} />
    </>
  );
}
