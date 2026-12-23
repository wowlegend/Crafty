// FarTrees.jsx: the forest past the loaded chunks, every tree the one the generator will grow there (world/farTrees.js), as
// one draw of squares that show its shape's picture. Tiles of trees are asked of the far-land worker as the eye moves and
// written nearest first, so near trees hide far ones before they are shaded.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { uniform } from 'three/tsl';
import * as THREE from 'three';
import TreeModelsWorker from '../render/trees/treeModels.worker.js?worker';
import { TREE_TILE, FAR_TREE_STRIDE, FAR_SHAPES } from './farTrees.js';
import { ATLAS_KINDS, bakeTreeAtlas } from './farTreeAtlas.js';
import { createFarTreeNodeMaterial } from './farTreeNodeMaterial.js';
import { setCrownTones } from './farGround.js';

/** Texels a side of one picture of a tree, by how far single trees stand. */
const pictureSize = (reach) => (reach >= 600 ? 128 : reach >= 380 ? 96 : 64);
/** The grown level the pictures are taken of: near enough whole, a quarter of the leaves. */
const SAT_FOR = 1;

/** The tiles within `reach` metres of (x, z), nearest first: [tx, tz, distance to the tile's middle]. */
function tilesRound(x, z, reach) {
  const out = [], half = TREE_TILE / 2, far = reach + half * Math.SQRT2;
  for (let tz = Math.floor((z - reach) / TREE_TILE); tz * TREE_TILE <= z + reach; tz++) {
    for (let tx = Math.floor((x - reach) / TREE_TILE); tx * TREE_TILE <= x + reach; tx++) {
      const d = Math.hypot(tx * TREE_TILE + half - x, tz * TREE_TILE + half - z);
      if (d < far) out.push([tx, tz, d]);
    }
  }
  return out.sort((a, b) => a[2] - b[2]);
}

/** Room for `count` trees in a geometry: one buffer, two attributes. */
function setRoom(g, count) {
  const trees = new THREE.InstancedInterleavedBuffer(new Float32Array(count * FAR_TREE_STRIDE), FAR_TREE_STRIDE).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('farTree', new THREE.InterleavedBufferAttribute(trees, 4, 0));
  g.setAttribute('farTreeLook', new THREE.InterleavedBufferAttribute(trees, 4, 4));
  g.userData.trees = trees;
}

function treeMesh() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  setRoom(g, 1);
  g.instanceCount = 0;
  const mesh = new THREE.Mesh(g);
  mesh.name = 'far-trees';
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.visible = false;
  return mesh;
}

/** Every shape the pictures are taken of, grown by the forest's own worker: resolves to { shapes, layers }. */
function growShapes() {
  const worker = new TreeModelsWorker();
  const shapes = new Map();
  let layers = null;
  const done = new Promise((resolve) => {
    worker.onmessage = ({ data }) => {
      if (data.type === 'layers') layers = data.layers; else shapes.set(data.shape, data.grown[SAT_FOR]);
      if (layers && shapes.size === ATLAS_KINDS.length * FAR_SHAPES) { worker.terminate(); resolve({ shapes, layers }); }
    };
  });
  worker.postMessage({ type: 'layers' });
  for (const kind of ATLAS_KINDS) for (let variant = 0; variant < FAR_SHAPES; variant++) worker.postMessage({ type: 'shape', kind, variant });
  return { done, stop: () => worker.terminate() };
}

export function FarTrees({ source, reach, cut }) {
  const gl = useThree((s) => s.gl);
  const [full, thin] = reach;
  const mesh = useMemo(treeMesh, []);
  const uReach = useMemo(() => uniform(new THREE.Vector2()), []);
  const grown = useRef(null);
  const baked = useRef(null); // { size, atlas, material }
  const field = useRef({ at: '', version: -1, tiles: [], wait: 0 });

  useEffect(() => {
    const { done, stop } = growShapes();
    done.then((g) => { grown.current = g; });
    return stop;
  }, []);
  useEffect(() => () => {
    mesh.geometry.dispose();
    const b = baked.current;
    if (b) { b.atlas.colour.dispose(); b.atlas.shape.dispose(); b.material.dispose(); baked.current = null; }
  }, [mesh]);

  useFrame(({ camera }) => {
    const size = pictureSize(full);
    if (grown.current && baked.current?.size !== size) {
      const old = baked.current;
      const atlas = bakeTreeAtlas(gl, grown.current.shapes, grown.current.layers, size);
      baked.current = { size, atlas, material: createFarTreeNodeMaterial({ atlas, reach: uReach, cut }) };
      setCrownTones(atlas.tones);
      mesh.material = baked.current.material;
      mesh.visible = mesh.geometry.instanceCount > 0;
      if (old) { old.atlas.colour.dispose(); old.atlas.shape.dispose(); old.material.dispose(); }
    }
    if (source.seed === null) return;
    uReach.value.set(full, thin);
    const f = field.current, { x, z } = camera.position, cell = TREE_TILE / 4;
    const at = `${source.generation},${thin},${Math.round(x / cell)},${Math.round(z / cell)}`;
    if (f.at !== at) {
      f.at = at; f.version = -1;
      f.tiles = tilesRound(x, z, thin);
      const near = new Set(f.tiles.map(([tx, tz]) => `${tx}_${tz}`));
      for (const key of source.trees.keys()) if (!near.has(key)) source.trees.delete(key);
      source.worker.postMessage({ type: 'trees', tiles: f.tiles.filter(([tx, tz]) => !source.trees.has(`${tx}_${tz}`)).map(([tx, tz]) => [tx, tz]) });
    }
    // Tiles come in by the dozen while the player walks: written together, a few times a second at most.
    f.wait -= 1;
    if (f.version === source.treesVersion || f.wait > 0) return;
    f.version = source.treesVersion;
    f.wait = 12;
    let count = 0;
    const show = [];
    for (const [tx, tz, d] of f.tiles) {
      const t = source.trees.get(`${tx}_${tz}`);
      if (!t) continue;
      // A tile wholly past the full ring draws only the share that is kept.
      const n = d - TREE_TILE * 0.71 > full ? t.kept : t.count;
      if (n) { show.push([t.data, n]); count += n; }
    }
    const g = mesh.geometry;
    if (g.userData.trees.count < count) setRoom(g, Math.ceil(count * 1.25));
    const { trees } = g.userData;
    let o = 0;
    for (const [data, n] of show) { trees.array.set(n * FAR_TREE_STRIDE === data.length ? data : data.subarray(0, n * FAR_TREE_STRIDE), o); o += n * FAR_TREE_STRIDE; }
    trees.clearUpdateRanges();
    trees.addUpdateRange(0, o);
    trees.needsUpdate = true;
    g.instanceCount = count;
    mesh.visible = count > 0 && !!baked.current;
  });
  return <primitive object={mesh} />;
}
