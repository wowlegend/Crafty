// pieces.ts — many shapes drawn as one thing. Each tree's shape was a mesh of its own, with its own buffers and its own
// list of trees: ninety draws in a frame, each with its checks, its buffers to bind and its list to send. Here the shapes of
// one material lie end to end in one set of buffers, everything placed lies in one list, sent once, and a mesh holds which
// runs of it to draw. The card still draws each shape by itself; the page says so in one go (quickDraws.ts reads `pieces`).
//
// A shape's index names its vertices by their place in the pool, not from the shape's own first one: with a `baseVertex`
// Metal on GitHub's Macs draws every shape but the first with another shape's vertices (leaves pulled into straws).
//
// Only quickDraws draws these: three itself would draw the buffers from end to end, so `instanceCount` stays 0 for it.
import * as THREE from 'three';

/** One run of vertices for each vertex buffer: `stride` numbers a vertex, and what is in them. */
export interface VertexRun { of: Float32ArrayConstructor | Uint8ArrayConstructor; stride: number; parts: [name: string, size: number, offset: number][] }
/** Where a shape lies in the pool. */
export interface Shape { first: number; count: number }
/** What a mesh draws: four whole numbers a piece: how many indices, how many placed things, the first of each. */
export interface Pieces { count: number; list: Uint32Array }
export type PiecedMesh = THREE.Mesh<THREE.InstancedBufferGeometry> & { pieces: Pieces; /** There for its shadow alone. */ castsOnly?: boolean };

type Numbers = Float32Array | Uint8Array;

export class PiecePool {
  readonly geometry = new THREE.InstancedBufferGeometry();
  /** The placed things' numbers, `stride` each: write them, then `sent(n)`. */
  placed: Float32Array;
  readonly stride: number;
  private readonly runs: readonly VertexRun[];
  private readonly parts: [name: string, size: number, offset: number][];
  private vertices = 0;
  private indices = 0;
  private buffers: THREE.InterleavedBuffer[] = [];
  private list!: THREE.InstancedInterleavedBuffer;

  constructor(runs: readonly VertexRun[], placed: { stride: number; parts: [name: string, size: number, offset: number][] }, room = { vertices: 32768, indices: 65536, placed: 256 }) {
    this.runs = runs;
    this.stride = placed.stride;
    this.parts = placed.parts;
    runs.forEach((run, i) => this.setRun(i, new run.of(room.vertices * run.stride)));
    this.geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(room.indices), 1));
    this.placed = new Float32Array(0);
    this.roomFor(room.placed);
    this.geometry.instanceCount = 0;
  }

  private setRun(i: number, array: Numbers) {
    const run = this.runs[i]!, buffer = this.buffers[i] = new THREE.InterleavedBuffer(array, run.stride);
    for (const [name, size, offset] of run.parts) this.geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, size, offset, run.of === Uint8Array));
  }

  /** Puts a shape at the end of the pool: an array for each vertex buffer, and its index. */
  add(arrays: readonly Numbers[], index: ArrayLike<number>): Shape {
    const n = arrays[0]!.length / this.runs[0]!.stride, base = this.vertices, first = this.indices;
    this.runs.forEach((run, i) => {
      const from = base * run.stride, old = this.buffers[i]!.array as Numbers;
      if (from + n * run.stride > old.length) {
        const wider = new run.of(Math.max(old.length * 2, from + n * run.stride));
        wider.set(old);
        this.setRun(i, wider);
      } else this.buffers[i]!.addUpdateRange(from, n * run.stride);
      (this.buffers[i]!.array as Numbers).set(arrays[i]!, from);
      this.buffers[i]!.needsUpdate = true;
    });
    let at = this.geometry.index!;
    if (first + index.length > at.array.length) {
      const wider = new Uint32Array(Math.max(at.array.length * 2, first + index.length));
      wider.set(at.array);
      this.geometry.setIndex(at = new THREE.BufferAttribute(wider, 1));
    } else at.addUpdateRange(first, index.length);
    const to = at.array as Uint32Array;
    for (let i = 0; i < index.length; i++) to[first + i] = index[i]! + base;
    at.needsUpdate = true;
    this.vertices += n;
    this.indices += index.length;
    return { first, count: index.length };
  }

  /** Room for `n` placed things. */
  roomFor(n: number) {
    if (n * this.stride <= this.placed.length) return;
    const wider = new Float32Array(Math.max(n * this.stride, this.placed.length * 2));
    wider.set(this.placed);
    this.placed = wider;
    this.list = new THREE.InstancedInterleavedBuffer(wider, this.stride);
    for (const [name, size, offset] of this.parts) this.geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.list, size, offset));
  }

  /** The first `n` placed things are written: they go to the card with the next draw. */
  sent(n: number) {
    this.list.clearUpdateRanges();
    if (n === 0) return;
    this.list.addUpdateRange(0, n * this.stride);
    this.list.needsUpdate = true;
  }

  mesh(material: THREE.Material): PiecedMesh {
    const mesh = new THREE.Mesh(this.geometry, material) as PiecedMesh;
    mesh.pieces = { count: 0, list: new Uint32Array(4 * 32) };
    mesh.frustumCulled = false; // what is listed is in view
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

/** Adds to what `pieces` draws: `n` of `shape`, from the placed thing `from` on. */
export function drawPiece(pieces: Pieces, shape: Shape, from: number, n: number) {
  const o = pieces.count * 4;
  if (o + 4 > pieces.list.length) { const wider = new Uint32Array(pieces.list.length * 2); wider.set(pieces.list); pieces.list = wider; }
  const { list } = pieces;
  list[o] = shape.count; list[o + 1] = n; list[o + 2] = shape.first; list[o + 3] = from;
  pieces.count += 1;
}
