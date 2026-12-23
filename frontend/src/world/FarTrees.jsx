// FarTrees.jsx: the forest past the loaded chunks, every tree the one the generator will grow there (world/farTrees.js), as
// one draw of squares that show its model's picture. Tiles of trees are asked of the far-land worker as the eye moves and
// written nearest first, so near trees hide far ones before they are shaded.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { uniform } from 'three/tsl';
import * as THREE from 'three';
import { TREE_TILE, FAR_TREE_STRIDE } from './farTrees.js';
import { bakeTreeAtlas } from './farTreeAtlas.js';
import { createFarTreeNodeMaterial } from './farTreeNodeMaterial.js';
import { loadTreeGeometries } from '../render/TreeField.jsx';

/** Texels a side of one picture of a tree, by how far single trees stand. */
const pictureSize = (reach) => (reach >= 600 ? 128 : reach >= 380 ? 96 : 64);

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

function treeMesh() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('farTree', new THREE.InstancedBufferAttribute(new Float32Array(4), FAR_TREE_STRIDE));
  g.instanceCount = 0;
  const mesh = new THREE.Mesh(g);
  mesh.name = 'far-trees';
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.visible = false;
  return mesh;
}

export function FarTrees({ source, reach, cut }) {
  const gl = useThree((s) => s.gl);
  const [full, thin] = reach;
  const mesh = useMemo(treeMesh, []);
  const uReach = useMemo(() => uniform(new THREE.Vector2()), []);
  const geometries = useRef(null);
  const baked = useRef(null); // { size, atlas, material }
  const field = useRef({ at: '', version: -1, tiles: [], asked: new Set(), wait: 0 });

  useEffect(() => {
    let live = true;
    loadTreeGeometries().then((g) => { if (live) geometries.current = g; });
    return () => { live = false; };
  }, []);
  useEffect(() => () => {
    mesh.geometry.dispose();
    const b = baked.current;
    if (b) { b.atlas.colour.dispose(); b.atlas.shape.dispose(); b.material.dispose(); baked.current = null; }
    if (geometries.current) for (const g of Object.values(geometries.current)) g?.dispose();
  }, [mesh]);

  useFrame(({ camera }) => {
    const size = pictureSize(full);
    if (geometries.current && baked.current?.size !== size) {
      const old = baked.current;
      const atlas = bakeTreeAtlas(gl, geometries.current, size);
      baked.current = { size, atlas, material: createFarTreeNodeMaterial({ atlas, reach: uReach, cut }) };
      mesh.material = baked.current.material;
      if (old) { old.atlas.colour.dispose(); old.atlas.shape.dispose(); old.material.dispose(); }
    }
    uReach.value.set(full, thin);
    const f = field.current, { x, z } = camera.position, cell = TREE_TILE / 4;
    if (source.seed === null) return;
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
    let attr = g.getAttribute('farTree');
    if (attr.count < count) {
      attr = new THREE.InstancedBufferAttribute(new Float32Array(Math.ceil(count * 1.25) * FAR_TREE_STRIDE), FAR_TREE_STRIDE).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('farTree', attr);
    }
    let o = 0;
    for (const [data, n] of show) { attr.array.set(n * FAR_TREE_STRIDE === data.length ? data : data.subarray(0, n * FAR_TREE_STRIDE), o); o += n * FAR_TREE_STRIDE; }
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, o);
    attr.needsUpdate = true;
    g.instanceCount = count;
    mesh.visible = count > 0 && !!baked.current;
  });
  return <primitive object={mesh} />;
}
