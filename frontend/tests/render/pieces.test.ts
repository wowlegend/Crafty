import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { PiecePool, drawPiece, type PiecedMesh } from '../../src/render/pieces.ts';
import { poolPainter } from '../../src/render/trees/treePainter.js';

const pool = (room?: ConstructorParameters<typeof PiecePool>[2]) => new PiecePool([{ of: Float32Array, stride: 3, parts: [['position', 3, 0]] }], { stride: 2, parts: [['at', 2, 0]] }, room);
const numbers = (n: number, from: number) => Float32Array.from({ length: n * 3 }, (_, i) => from + i);

/** What a piece draws, read the way the card reads it: a vertex for each index, and the placed things. */
function drawn(p: PiecePool, mesh: PiecedMesh) {
  const at = p.geometry.getAttribute('position'), index = p.geometry.index!.array, out = [];
  const { list, count } = mesh.pieces;
  for (let i = 0; i < count; i++) {
    const [n, times, first, base, from] = list.subarray(i * 5, i * 5 + 5) as unknown as [number, number, number, number, number];
    out.push({ x: Array.from({ length: n }, (_, k) => at.getX(index[first + k]! + base)), placed: Array.from({ length: times }, (_, k) => p.placed[(from + k) * p.stride]) });
  }
  return out;
}

describe('many shapes drawn as one thing', () => {
  it('draws each shape with its own vertices and its own places, however far the pool has grown', () => {
    const p = pool({ vertices: 4, indices: 3, placed: 1 }), mesh = p.mesh(new THREE.MeshBasicMaterial());
    const a = p.add([numbers(3, 0)], [0, 1, 2]), b = p.add([numbers(4, 100)], [0, 1, 2, 2, 3, 0]);
    p.roomFor(3);
    p.placed.set([7, 0, 8, 0, 9, 0]);
    drawPiece(mesh.pieces, b, 0, 2);
    drawPiece(mesh.pieces, a, 2, 1);
    p.sent(3);
    expect(drawn(p, mesh)).toEqual([{ x: [100, 103, 106, 106, 109, 100], placed: [7, 8] }, { x: [0, 3, 6], placed: [9] }]);
    expect(p.geometry.instanceCount, 'three by itself would draw the pool from end to end').toBe(0);
  });

  it('holds a forest: near shapes first, shadows apart, a shape that is still growing left out', () => {
    const grown = (from: number) => [0, 1, 2].map((l) => ({ place: Float32Array.from({ length: 15 }, () => from + l), look: new Uint8Array(48), index: new Uint16Array([0, 1, 2]) }));
    const shapes: Record<string, ReturnType<typeof grown> | null> = { 'oak-0': grown(10), 'pine-1': null };
    const painter = poolPainter(new THREE.Texture() as never, () => ({ body: Object.assign(new THREE.MeshBasicMaterial(), { uniforms: {} }), shadow: new THREE.MeshBasicMaterial() }) as never);
    const tree = (x: number) => ({ data: [x, ...Array(11).fill(0)] });
    const draw = (shape: string, level: number, shadow: boolean, ...x: number[]) => ({ shape, level, shadow, trees: x.map(tree), shares: x.map(() => 1), count: x.length });
    const fresh = painter.all([draw('oak-0', 2, false, 5), draw('oak-0', 0, false, 1, 2), draw('oak-0', 1, true, 1), draw('pine-1', 0, false, 3)], (s: string) => shapes[s]);
    const [stand, cast] = painter.meshes as PiecedMesh[];
    const first = (m: PiecedMesh) => Array.from({ length: m.pieces.count }, (_, i) => { const [, n, at, base, from] = m.pieces.list.subarray(i * 5, i * 5 + 5) as unknown as number[]; const g = m.geometry; return [g.getAttribute('position').getX(g.index!.array[at!]! + base!), Array.from({ length: n! }, (_, k) => g.getAttribute('treeAt').getX(from! + k))]; });
    expect(fresh).toBe(true);
    expect(first(stand!)).toEqual([[10, [1, 2]], [12, [5]]]);
    expect(first(cast!)).toEqual([[11, [1]]]);
    expect(painter.all([draw('oak-0', 0, false, 1)], (s: string) => shapes[s])).toBe(false);
  });
});
