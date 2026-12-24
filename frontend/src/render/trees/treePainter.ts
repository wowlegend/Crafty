// What draws the forest: every shape at every level in one geometry, in the tree material (treeNodeMaterial.ts).
import * as THREE from 'three';
import type { Draw, Tree } from './forest.ts';
import type { FoliageTextures } from './foliage.ts';
import { PiecePool, drawPiece, type PiecedMesh, type Shape } from '../pieces.ts';
import { INSTANCE_FLOATS, type Grown } from './treeGeometry.ts';
import { TreeNodeMaterial, TreeShadowNodeMaterial } from './treeNodeMaterial.ts';

type Clocks = Record<'time' | 'tick', { value: number }>;
type MakeMaterials = (layers: FoliageTextures) => { body: THREE.Material & { uniforms: Clocks }; shadow: THREE.Material };
const makeMaterials: MakeMaterials = (layers) => ({ body: new TreeNodeMaterial(layers), shadow: new TreeShadowNodeMaterial(layers) });

/** The forest as two meshes, each every shape at every level: what stands in view, and what casts a shadow. */
export interface TreePainter {
  uniforms: Clocks;
  meshes: [stand: PiecedMesh, cast: PiecedMesh];
  /** One tree by itself, in a mesh of its own that may be turned. */
  one(grown: Grown, tree: Pick<Tree, 'data'>): THREE.Mesh;
  /** The forest's draws for this frame; `grownOf(shape)` its three levels, or null while they grow, and after them the near two without their leaves, for the
   *  draws that are `leafy`: theirs are drawn as leaves (render/sward). True when a new shape casts. */
  all(draws: readonly Draw[], grownOf: (shape: string) => readonly Grown[] | null | undefined, leafy?: (d: Draw) => boolean): boolean;
  dispose(): void;
}
export function treePainter(layers: FoliageTextures, make: MakeMaterials = makeMaterials): TreePainter {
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
    uniforms: body.uniforms,
    meshes: [stand, cast],
    one(grown, tree) {
      const g = new THREE.InstancedBufferGeometry(), place = new THREE.InterleavedBuffer(grown.place, 5), look = new THREE.InterleavedBuffer(grown.look, 16), own = new THREE.InstancedInterleavedBuffer(Float32Array.from(tree.data), INSTANCE_FLOATS);
      g.setAttribute('position', new THREE.InterleavedBufferAttribute(place, 3, 0)); g.setAttribute('uv', new THREE.InterleavedBufferAttribute(place, 2, 3));
      ['facing', 'tint', 'sway', 'skin'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(look, 4, i * 4, true)));
      ['treeAt', 'treeTurn', 'treeLook'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(own, 4, i * 4)));
      g.setIndex(new THREE.BufferAttribute(grown.index, 1));
      g.instanceCount = 1;
      // Laid out as the pool is, and its shadow cast by a mesh of its own as the forest's is, so that it is drawn by the programs the forest already has: with
      // others, the first tree a player felled was gone from over its stump until the browser had built them.
      const mesh = Object.assign(new THREE.Mesh(g, body), { share(share: number) { own.array[INSTANCE_FLOATS - 1] = share; own.needsUpdate = true; } });
      const its = Object.assign(new THREE.Mesh(g, shadow), { name: 'felled-shadow', castsOnly: true, castShadow: true, matrixAutoUpdate: false, frustumCulled: false });
      mesh.receiveShadow = true;
      return mesh.add(its);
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
