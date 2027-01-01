// FarTreesView.tsx: the forest past the loaded chunks, every tree the one the generator will grow there (world/farTrees.ts), as
// one draw of squares that show its shape's picture. Tiles of trees are asked of the far-land worker as the eye moves and
// written nearest first, so near trees hide far ones before they are shaded.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { uniform } from 'three/tsl';
import * as THREE from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { helper } from '../utils/helpers.ts';
import { foliageLayers, type FoliageLayers } from '../render/trees/foliage.ts';
import { TREE_TILE, FAR_TREE_STRIDE, FAR_SHAPES, without, type TreeTile } from './farTrees.ts';
import { ATLAS_KINDS, atlasLeaves, bakeTreeAtlas, type GrownTree, type TreeAtlas } from './farTreeAtlas.ts';
import { createFarTreeNodeMaterial } from './farTreeNodeMaterial.ts';
import { setCrownTones } from './farGround.ts';
import { beyondReach, beyondTrees, farWoods, treesBeyond } from './beyondTrees.ts';
import { onGraphicsBack } from '../render/graphicsBack.ts';
import { canDraw } from '../render/letGo.ts';
import { inWaveHere, waveHere } from './standingWaveHere.ts';
import type { Wave } from './standingWave.ts';
import type { FarSource } from './FarLand.tsx';
import type { ChunkCut } from './farLandNodeMaterial.ts';

/** Texels a side of one picture of a tree, by how far single trees stand. */
const pictureSize = (reach: number) => (reach >= 600 ? 128 : 96);
/** The grown level the pictures are taken of: near enough whole, a quarter of the leaves. Growing the other two took three quarters of the work. */
const SAT_FOR = 1;

/** How far the eye goes, each way, before the tiles round it are picked anew, metres. */
const FOLLOW_M = 24;

type TileAt = [tx: number, tz: number, d: number];
/** The tiles within `reach` metres of (x, z), nearest first; `d` is the distance to the tile's middle. */
function tilesRound(x: number, z: number, reach: number) {
  const out: TileAt[] = [], half = TREE_TILE / 2, far = reach + half * Math.SQRT2;
  for (let tz = Math.floor((z - reach) / TREE_TILE); tz * TREE_TILE <= z + reach; tz++) {
    for (let tx = Math.floor((x - reach) / TREE_TILE); tx * TREE_TILE <= x + reach; tx++) {
      const d = Math.hypot(tx * TREE_TILE + half - x, tz * TREE_TILE + half - z);
      if (d < far) out.push([tx, tz, d]);
    }
  }
  return out.sort((a, b) => a[2] - b[2]);
}

/** Room for `count` trees in a geometry: one buffer, two attributes. */
function setRoom(g: THREE.InstancedBufferGeometry, count: number) {
  const trees = new THREE.InstancedInterleavedBuffer(new Float32Array(count * FAR_TREE_STRIDE), FAR_TREE_STRIDE);
  g.setAttribute('farTree', new THREE.InterleavedBufferAttribute(trees, 4, 0));
  g.setAttribute('farTreeLook', new THREE.InterleavedBufferAttribute(trees, 4, 4));
  return trees;
}

function treeMesh() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const trees = setRoom(g, 1);
  g.instanceCount = 0;
  const mesh = new THREE.Mesh(g);
  mesh.name = 'far-trees';
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.visible = false;
  return { mesh, trees };
}

interface Grown { shapes: Map<string, GrownTree>; layers: FoliageLayers }
/** From render/trees/treeModels.job.ts, asked for shapes alone. */
interface FromModels { type: 'shape'; shape: string; grown: GrownTree[] }
/** Every shape the pictures are taken of, grown by the forest's own worker. */
function growShapes() {
  const worker = helper('trees');
  const shapes = new Map<string, GrownTree>();
  const done = new Promise<Grown>((resolve) => {
    worker.onmessage = ({ data }: MessageEvent<FromModels>) => {
      shapes.set(data.shape, data.grown[0]);
      if (shapes.size === ATLAS_KINDS.length * FAR_SHAPES) { foliageLayers().then((layers) => resolve({ shapes, layers })); }
    };
  });
  for (const kind of ATLAS_KINDS) for (let variant = 0; variant < FAR_SHAPES; variant++) worker.postMessage({ type: 'shape', kind, variant, level: SAT_FOR, sits: true });
  return { done, stop: () => worker.terminate() };
}

export function FarTrees({ source, reach, cut }: { source: FarSource; reach: readonly [all: number, thinned: number]; cut: ChunkCut }) {
  const gl = useThree((s) => s.gl) as unknown as WebGPURenderer; // the one renderer this is mounted under
  const [full, thin] = reach;
  const drawn = useMemo(treeMesh, []), { mesh } = drawn;
  const uReach = useMemo(() => uniform(new THREE.Vector2()), []), uBeyond = useMemo(() => uniform(0), []);
  const grown = useRef<Grown | null>(null);
  const baked = useRef<{ size: number; atlas: TreeAtlas; material: THREE.Material } | null>(null);
  const field = useRef<{ x: number; z: number; thin: number; generation: number; version: number; tiles: TileAt[]; /** Nearly every tile has come. */ all: boolean; wait: number; /** The great wave as it was when they were written, and the tiles without the trees in its ice. */ ice: Wave | null; bare: WeakMap<TreeTile, TreeTile> }>({ x: NaN, z: NaN, thin, generation: -1, version: -1, tiles: [], all: false, wait: 0, ice: null, bare: new WeakMap() });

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

  const gone = useRef(false), baking = useRef(false), left = useRef(false);
  useEffect(() => { left.current = false; return () => { left.current = true; }; }, []);
  useEffect(() => onGraphicsBack(() => { gone.current = true; }), []);

  useFrame(({ camera }) => {
    const size = pictureSize(full);
    if (grown.current && !baking.current && (baked.current?.size !== size || gone.current) && canDraw(atlasLeaves(grown.current.layers, size))) {
      gone.current = false;
      baking.current = true;
      bakeTreeAtlas(gl, grown.current.shapes, grown.current.layers, size).then((atlas) => {
        baking.current = false;
        if (left.current || gone.current) { atlas.colour.dispose(); atlas.shape.dispose(); return; } // drawn on a card that is gone, it is drawn again
        const old = baked.current;
        baked.current = { size, atlas, material: createFarTreeNodeMaterial({ atlas, reach: uReach, cut, beyond: uBeyond }) };
        setCrownTones(atlas.tones);
        mesh.material = baked.current.material;
        mesh.visible = mesh.geometry.instanceCount > 0;
        if (old) { old.atlas.colour.dispose(); old.atlas.shape.dispose(); old.material.dispose(); }
      }, (error) => console.error('The far forest has no pictures:', error));
    }
    if (source.world === null) return;
    uReach.value.set(full, thin);
    uBeyond.value = beyondTrees.drawn;
    const f = field.current, { x, z } = camera.position, near = Math.abs(x - f.x) < FOLLOW_M && Math.abs(z - f.z) < FOLLOW_M;
    if (!near || f.generation !== source.generation || f.thin !== thin) {
      f.x = x; f.z = z; f.generation = source.generation; f.thin = thin; f.version = -1;
      f.tiles = tilesRound(x, z, thin);
      const kept = new Set(f.tiles.map(([tx, tz]) => `${tx}_${tz}`));
      for (const key of source.trees.keys()) if (!kept.has(key)) source.trees.delete(key);
      source.worker.postMessage({ type: 'trees', tiles: f.tiles.filter(([tx, tz]) => !source.trees.has(`${tx}_${tz}`)).map(([tx, tz]) => [tx, tz]) });
    }
    // Tiles come in by the dozen while the player walks: written together, a few times a second at most.
    f.wait -= 1;
    farWoods.stand = f.all && f.version >= 0 && !!baked.current;
    if ((f.version === source.treesVersion && f.ice === waveHere()) || f.wait > 0) return;
    f.version = source.treesVersion;
    f.wait = 12;
    // In a world from before the great wave trees stand in its ice (render/TreeField.tsx).
    if (f.ice !== waveHere()) { f.ice = waveHere(); f.bare = new WeakMap(); }
    const tileAt = (tx: number, tz: number) => {
      const t = source.trees.get(`${tx}_${tz}`);
      if (!t || !f.ice) return t;
      let bare = f.bare.get(t);
      if (!bare) f.bare.set(t, bare = without(t, inWaveHere));
      return bare;
    };
    // Real trees stand nearer than a picture is good for: those the eye can come within reach of before it is asked again.
    beyondTrees.reach = beyondReach(full);
    if (beyondTrees.reach) {
      beyondTrees.list = treesBeyond(f.tiles.flatMap(([tx, tz]) => { const t = tileAt(tx, tz); return t ? [[tx, tz, t] as const] : []; }), x, z, beyondTrees.reach + FOLLOW_M * 1.5, source.world.seed);
      beyondTrees.version += 1;
    }
    let count = 0, here = 0;
    const show: [data: Float32Array, n: number][] = [];
    for (const [tx, tz, d] of f.tiles) {
      const t = tileAt(tx, tz);
      if (!t) continue;
      here += 1;
      // A tile wholly past the full ring draws only the share that is kept.
      const n = d - TREE_TILE * 0.71 > full ? t.kept : t.count;
      if (n) { show.push([t.data, n]); count += n; }
    }
    f.all = here > f.tiles.length * 0.9;
    const g = mesh.geometry;
    if (drawn.trees.count < count) drawn.trees = setRoom(g, Math.ceil(count * 1.25));
    const { trees } = drawn;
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
