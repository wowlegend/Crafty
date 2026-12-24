// What draws a level of a shape: one instanced geometry in the tree material (treeNodeMaterial.ts). Where the browser has no graphics card for the
// game to draw with (quickDraws.ts drawsPieces is false) the trees are plain: the same shapes in three's own lambert, a leaf cut out of the first
// painted layer, no wind and no cross-fade.
import * as THREE from 'three';
import type { Draw, Tree } from './forest.ts';
import type { FoliageLayers, FoliageTextures } from './foliage.ts';
import { PiecePool, drawPiece, type PiecedMesh, type Shape } from '../pieces.ts';
import { drawsPieces } from '../quickDraws.ts';
import { INSTANCE_FLOATS, type Grown } from './treeGeometry.ts';
import type { LeafLevel } from './leafLayers.ts';
import { TreeNodeMaterial, TreeShadowNodeMaterial } from './treeNodeMaterial.ts';

type Clocks = Record<'time' | 'tick', { value: number }>;
type MakeMaterials = (layers: FoliageTextures) => { body: THREE.Material & { uniforms: Clocks }; shadow: THREE.Material };
const makeMaterials: MakeMaterials = (layers) => ({ body: new TreeNodeMaterial(layers), shadow: new TreeShadowNodeMaterial(layers) });

/** Room a draw starts with; it doubles when full. */
const ROOM = 16;

/** The forest as two meshes, each every shape at every level: what stands in view, and what casts a shadow. */
export interface PoolPainter {
  casts: 'apart';
  uniforms: Clocks | null;
  meshes: [stand: PiecedMesh, cast: PiecedMesh];
  /** The forest's draws for this frame; `grownOf(shape)` its three levels, or null while they grow, and after them the near two without their leaves, for the
   *  draws that are `leafy`: theirs are drawn as leaves (render/sward). True when a new shape casts. */
  /** One tree by itself, in a mesh of its own that may be turned. */
  one(grown: Grown, tree: Pick<Tree, 'data'>): THREE.Mesh;
  all(draws: readonly Draw[], grownOf: (shape: string) => readonly Grown[] | null | undefined, leafy?: (d: Draw) => boolean): boolean;
  dispose(): void;
}
/** A mesh for each level of each shape: a tree's shadow falls from the tree itself. */
export interface PlainPainter {
  casts: 'itself';
  uniforms: null;
  one(grown: Grown, tree: Pick<Tree, 'data'>): THREE.Mesh;
  /** With nothing in it yet. */
  mesh(grown: Grown): THREE.Mesh;
  /** Put this frame's trees in it. */
  fill(mesh: THREE.Mesh, d: Pick<Draw, 'trees' | 'shares' | 'count'>): void;
  dispose(): void;
}

/** `textures(layers)` puts the layers on the card for the tree material (foliage.ts). */
export function treePainter(layers: FoliageLayers, textures: (layers: FoliageLayers) => FoliageTextures): PoolPainter | PlainPainter {
  return drawsPieces ? poolPainter(textures(layers)) : plainPainter(layers.detail);
}

export function poolPainter(layers: FoliageTextures, make: MakeMaterials = makeMaterials): PoolPainter {
  const { body, shadow } = make(layers);
  const pool = new PiecePool(
    [{ of: Float32Array, stride: 5, parts: [['position', 3, 0], ['uv', 2, 3]] }, { of: Uint8Array, stride: 16, parts: ['facing', 'tint', 'sway', 'skin'].map((name, i) => [name, 4, i * 4] as [string, number, number]) }],
    { stride: INSTANCE_FLOATS, parts: ['treeAt', 'treeTurn', 'treeLook'].map((name, i) => [name, 4, i * 4] as [string, number, number]) },
  );
  const stand = pool.mesh(body), cast = pool.mesh(shadow);
  stand.name = 'trees'; cast.name = 'tree-shadows';
  stand.receiveShadow = true; cast.castShadow = true;
  cast.castsOnly = true;
  const shapes = new Map<string, Shape>(); // `${shape}-${level}` -> where it lies in the pool
  return {
    casts: 'apart',
    uniforms: body.uniforms,
    meshes: [stand, cast],
    one(grown, tree) {
      const g = new THREE.InstancedBufferGeometry(), place = new THREE.InterleavedBuffer(grown.place, 5), look = new THREE.InterleavedBuffer(grown.look, 16);
      g.setAttribute('position', new THREE.InterleavedBufferAttribute(place, 3, 0)); g.setAttribute('uv', new THREE.InterleavedBufferAttribute(place, 2, 3));
      ['facing', 'tint', 'sway', 'skin'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(look, 4, i * 4, true)));
      ['treeAt', 'treeTurn', 'treeLook'].forEach((name, i) => g.setAttribute(name, new THREE.InstancedBufferAttribute(Float32Array.from(tree.data.slice(i * 4, i * 4 + 4)), 4)));
      g.setIndex(new THREE.BufferAttribute(grown.index, 1));
      g.instanceCount = 1;
      const own = g.getAttribute('treeLook') as THREE.InstancedBufferAttribute;
      const mesh = Object.assign(new THREE.Mesh(g, body), { share(share: number) { own.array[3] = share; own.needsUpdate = true; } });
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    },
    all(draws, grownOf, leafy = () => false) {
      let n = 0, fresh = false;
      stand.pieces.count = cast.pieces.count = 0;
      for (const d of draws) n += d.count;
      pool.roomFor(n);
      const a = pool.placed;
      let at = 0;
      // The near trees first: what they hide is not shaded.
      for (let level = 0; level < 3; level++) for (const d of draws) {
        if (d.level !== level || d.count === 0) continue;
        const which = level < 2 && !d.shadow && leafy(d) ? level + 3 : level, key = `${d.shape}-${which}`;
        let shape = shapes.get(key);
        if (!shape) {
          const grown = grownOf(d.shape)?.[which];
          if (!grown) continue;
          shapes.set(key, shape = pool.add([grown.place, grown.look], grown.index));
          fresh = true;
        }
        for (let i = 0; i < d.count; i++) {
          const o = (at + i) * INSTANCE_FLOATS, from = d.trees[i].data;
          for (let k = 0; k < INSTANCE_FLOATS - 1; k++) a[o + k] = from[k];
          a[o + INSTANCE_FLOATS - 1] = d.shares[i];
        }
        drawPiece(d.shadow ? cast.pieces : stand.pieces, shape, at, d.count);
        at += d.count;
      }
      pool.sent(at);
      return fresh;
    },
    dispose() { body.dispose(); shadow.dispose(); pool.geometry.dispose(); },
  };
}

function plainPainter(levels: LeafLevel[]): PlainPainter {
  const { width: size } = levels[0], px = levels[0].data.slice(0, size * size * 4);
  for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = 255;
  const map = new THREE.DataTexture(px, size, size);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  const body = new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide });
  const m = new THREE.Matrix4(), lean = new THREE.Matrix4();
  const plainGeometry = (a: Grown) => {
    const n = a.place.length / 5, position = new Float32Array(n * 3), normal = new Float32Array(n * 3), color = new Float32Array(n * 3), at = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 3; c++) {
        position[i * 3 + c] = a.place[i * 5 + c];
        normal[i * 3 + c] = a.look[i * 16 + c] / 127.5 - 1;
        color[i * 3 + c] = (a.look[i * 16 + 4 + c] / 255) ** 2 * (0.4 + 0.6 * a.look[i * 16 + 7] / 255);
      }
      // Bark reads one texel in the middle of a leaf, which is solid.
      const leaf = a.look[i * 16 + 13] > 127;
      at[i * 2] = leaf ? a.place[i * 5 + 3] : 0.5; at[i * 2 + 1] = leaf ? a.place[i * 5 + 4] : 0.5;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    g.setAttribute('color', new THREE.BufferAttribute(color, 3)); g.setAttribute('uv', new THREE.BufferAttribute(at, 2));
    g.setIndex(new THREE.BufferAttribute(a.index, 1));
    return g;
  };
  const plain: PlainPainter = {
    casts: 'itself',
    uniforms: null,
    one(grown, tree) {
      const mesh = plain.mesh(grown);
      plain.fill(mesh, { trees: [tree as Tree], shares: [1], count: 1 });
      return mesh;
    },
    mesh(grown) {
      const mesh = new THREE.InstancedMesh(plainGeometry(grown), body, ROOM);
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    },
    fill(it, d) {
      const mesh = it as THREE.InstancedMesh; // as mesh() made it
      if (d.count > mesh.instanceMatrix.count) mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(d.count, mesh.instanceMatrix.count * 2) * 16), 16);
      let n = 0;
      for (let i = 0; i < d.count; i++) {
        const share = d.shares[i]; // f from the nearer level, -f from the next one, which holds what is left of it
        if (share > 0 ? share < 0.5 : share <= -0.5) continue; // no pixel to share here: the level with the larger part draws it whole
        const [x, y, z, s, c, sn, lx, lz] = d.trees[i].data;
        m.set(c * s, 0, sn * s, x, 0, s, 0, y, -sn * s, 0, c * s, z, 0, 0, 0, 1);
        lean.set(1, lx, 0, 0, 0, 1, 0, 0, 0, lz, 1, 0, 0, 0, 0, 1);
        m.multiply(lean).toArray(mesh.instanceMatrix.array, n * 16);
        n += 1;
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.count = n;
    },
    dispose() { map.dispose(); body.dispose(); },
  };
  return plain;
}
