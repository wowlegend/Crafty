// pieces.ts — many shapes drawn as one thing. Each tree's shape was a mesh of its own, with its own buffers and its own
// list of trees: ninety draws in a frame, each with its checks, its buffers to bind and its list to send. Here the shapes of
// one material lie end to end in one set of buffers, everything placed lies in one list, sent once, and a mesh holds which
// runs of it to draw. The card still draws each shape by itself; the page says so in one go (quickDraws.ts reads `pieces`).
//
// Only quickDraws draws these: three itself would draw the buffers from end to end, so `instanceCount` stays 0 for it.
import * as THREE from 'three';

/** One run of vertices for each vertex buffer: `stride` numbers a vertex, and what is in them. */
export interface VertexRun { of: Float32ArrayConstructor | Uint8ArrayConstructor; stride: number; parts: [name: string, size: number, offset: number][] }
/** Where a shape lies in the pool. */
export interface Shape { first: number; count: number; base: number }
/** What a mesh draws: five whole numbers a piece, as drawIndexed takes them. */
export interface Pieces { count: number; list: Uint32Array }
export type PiecedMesh = THREE.Mesh<THREE.InstancedBufferGeometry> & { pieces: Pieces; /** There for its shadow alone. */ castsOnly?: boolean };

type Numbers = Float32Array | Uint8Array;

/** What is outgrown is made this much larger: all of it goes to the card anew each time, and what is more than needed lies empty there and in the page. */
const WIDER = 1.25;
const roomier = (now: number, needed: number) => Math.max(Math.ceil(now * WIDER), needed);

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
  private outgrown: Pick<THREE.BufferGeometry, 'attributes' | 'index'> | null = null;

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

  /** Takes what it has outgrown off the card, which lets go of a buffer only as a geometry that holds it is disposed: so this one is, while it holds nothing else. */
  private letGo() {
    const { geometry, outgrown } = this, held = geometry.attributes, { index } = geometry;
    this.outgrown = null;
    geometry.attributes = outgrown!.attributes; geometry.index = outgrown!.index;
    geometry.dispose();
    geometry.attributes = held; geometry.index = index;
  }
  /** Another buffer comes in the place of the one attribute `name` reads, or of the index. Of several in one frame the card has only seen the first. */
  private leaves(name?: string) {
    const { attributes, index } = this.geometry, all = (this.outgrown ??= { attributes: {}, index: null });
    if (name) all.attributes[name] ??= attributes[name]!; else all.index ??= index;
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
        const wider = new run.of(roomier(old.length / run.stride, base + n) * run.stride);
        wider.set(old);
        this.leaves(run.parts[0]![0]);
        this.setRun(i, wider);
      } else this.buffers[i]!.addUpdateRange(from, n * run.stride);
      (this.buffers[i]!.array as Numbers).set(arrays[i]!, from);
      this.buffers[i]!.needsUpdate = true;
    });
    let at = this.geometry.index!;
    if (first + index.length > at.array.length) {
      const wider = new Uint32Array(roomier(at.array.length, first + index.length));
      wider.set(at.array);
      this.leaves();
      this.geometry.setIndex(at = new THREE.BufferAttribute(wider, 1));
    } else at.addUpdateRange(first, index.length);
    (at.array as Uint32Array).set(index, first);
    at.needsUpdate = true;
    this.vertices += n;
    this.indices += index.length;
    return { first, count: index.length, base };
  }

  /** Room for `n` placed things. */
  roomFor(n: number) {
    if (n * this.stride <= this.placed.length) return;
    const wider = new Float32Array(Math.max(n * this.stride, this.placed.length * 2));
    wider.set(this.placed);
    if (this.list) this.leaves(this.parts[0]![0]);
    this.placed = wider;
    this.list = new THREE.InstancedInterleavedBuffer(wider, this.stride);
    for (const [name, size, offset] of this.parts) this.geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.list, size, offset));
  }

  /** The first `n` placed things are written: they go to the card with the next draw. */
  sent(n: number) {
    if (this.outgrown) this.letGo();
    this.list.clearUpdateRanges();
    if (n === 0) return;
    this.list.addUpdateRange(0, n * this.stride);
    this.list.needsUpdate = true;
  }

  mesh(material: THREE.Material): PiecedMesh {
    const mesh = new THREE.Mesh(this.geometry, material) as PiecedMesh;
    mesh.pieces = { count: 0, list: new Uint32Array(5 * 32) };
    mesh.frustumCulled = false; // what is listed is in view
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

/** Adds to what `pieces` draws: `n` of `shape`, from the placed thing `from` on. */
export function drawPiece(pieces: Pieces, shape: Shape, from: number, n: number) {
  const o = pieces.count * 5;
  if (o + 5 > pieces.list.length) { const wider = new Uint32Array(pieces.list.length * 2); wider.set(pieces.list); pieces.list = wider; }
  const { list } = pieces;
  list[o] = shape.count; list[o + 1] = n; list[o + 2] = shape.first; list[o + 3] = shape.base; list[o + 4] = from;
  pieces.count += 1;
}
