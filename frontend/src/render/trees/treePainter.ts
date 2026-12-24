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
  /** The forest's draws for this frame, each from the level `levelOf` says; until that has grown another of its shape stands for it. True when a new shape casts. */
  all(draws: readonly Draw[], take: Take, levelOf?: (d: Draw) => number): boolean;
  dispose(): void;
}
/** Hands over a level of a shape for good, once: the pool keeps it. Null while there is none, and then it is asked for if `ask` says so. */
export type Take = (shape: string, level: number, ask: boolean) => Grown | null | undefined;
/** What stands for each level while it grows, the likest first. */
const OTHERS = [[1, 2], [2, 0], [1, 0]] as const;
export function treePainter(layers: FoliageTextures, make: MakeMaterials = makeMaterials): TreePainter {
  const { body, shadow } = make(layers);
  const pool = new PiecePool(
    [{ of: Float32Array, stride: 5, parts: [['position', 3, 0], ['uv', 2, 3]] }, { of: Uint8Array, stride: 16, parts: ['facing', 'tint', 'sway', 'skin'].map((name, i) => [name, 4, i * 4] as [string, number, number]) }],
    { stride: INSTANCE_FLOATS, parts: ['treeAt', 'treeTurn', 'treeLook'].map((name, i) => [name, 4, i * 4] as [string, number, number]) },
    // What stands round the Hearth, with the great trees and the ruins in sight of it. A walk of a kilometre brings it to 200,000 and 540,000.
    { vertices: 120_000, indices: 320_000, placed: 512 },
  );
  const stand = pool.mesh(body), cast = pool.mesh(shadow);
  stand.name = 'trees'; cast.name = 'tree-shadows';
  stand.receiveShadow = true; cast.castShadow = true;
  cast.castsOnly = true;
  const shapes = new Map<string, Shape>(); // `${shape}-${level}` -> where it lies in the pool
  let fresh = false;
  function lies(name: string, level: number, take: Take, ask: boolean) {
    const key = `${name}-${level}`, known = shapes.get(key), grown = known ? null : take(name, level, ask);
    if (!grown) return known;
    const shape = pool.add([grown.place, grown.look], grown.index);
    shapes.set(key, shape);
    fresh = true;
    return shape;
  }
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
    all(draws, take, levelOf = (d) => d.level) {
      let n = 0;
      fresh = false;
      stand.pieces.count = cast.pieces.count = 0;
      for (const d of draws) n += d.count;
      pool.roomFor(n);
      const a = pool.placed;
      let at = 0;
      // The near trees first: what they hide is not shaded.
      for (let level = 0; level < 3; level++) for (const d of draws) {
        if (d.level !== level || d.count === 0) continue;
        const shape = lies(d.shape, levelOf(d), take, true) ?? lies(d.shape, OTHERS[level]![0], take, false) ?? lies(d.shape, OTHERS[level]![1], take, false);
        if (!shape) continue;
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
