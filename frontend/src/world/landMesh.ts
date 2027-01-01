// landMesh.js — the land of every standing chunk as one drawn object. A chunk used to be a mesh of its own, and three's
// renderer prepares each mesh in JavaScript, once for the view and once for every sun cascade it falls in: some 250 of the
// 480 draws a frame made, and most of the main thread's frame. Here every chunk's vertices lie in one shared set of buffers
// and the object draws a range for each chunk a camera sees, which costs the renderer one object a pass.
//
// It is a THREE.BatchedMesh to the renderer, for the one thing it gives no other mesh: many index ranges from one object
// (three r188, WebGPUBackend.draw). Its own bookkeeping is not used. It gives each item
// a matrix, where the chunks' vertices are written in world metres and share the identity; and it hands out buffer space it
// takes back only by repacking everything, where chunks come and go for as long as the player walks.
import * as THREE from 'three';
import { CHUNK_SIZE } from './chunkLayout.ts';
import type { packMesh } from './chunkPayload.ts';
import { paneMaterial } from '../render/paneMaterial.ts';
import type { Cliffs } from './relief.ts';

const MAX_RANGES = 512;
/** Whether the models that stand over blocks are here (missions/rift/scene.tsx). Until then the blocks are drawn for an eye `from` this height up, for a
 *  game that was saved standing on them, and from below there is nothing: bare steps of stone in the sky were the first thing a new player saw. */
export const clothes = { on: false, from: 90 };
/** Rings of chunks round the camera whose caves are drawn from outside. Past them, and past the loaded land, what is seen through a mouth is missions/MouthRock.tsx. */
export const CAVE_RINGS = 3;
const LAYOUT = [['position', 3, 'positions'], ['normal', 3, 'normals'], ['uv', 2, 'uvs'], ['color', 3, 'colors'], ['aAO', 1, 'ao']] as const;
/** A chunk's mesh as the worker sent it (world/chunkPayload.js). */
type ChunkMesh = Pick<ReturnType<typeof packMesh>, (typeof LAYOUT)[number][2] | 'indices' | 'surfaceIndexCount' | 'drawnIndexCount' | 'glassFrom' | 'sphere'> & { cliffs?: Cliffs | null };

type Space = ReturnType<typeof createSpace>;
/** Space in a buffer of `capacity` items, handed out first fit and joined up again as it comes back. */
export function createSpace(capacity: number) {
  let free = [{ start: 0, size: capacity }];
  return {
    /** The start of `size` free items, or -1. */
    take(size: number) {
      const i = free.findIndex((f) => f.size >= size);
      if (i < 0) return -1;
      const { start } = free[i];
      if (free[i].size === size) free.splice(i, 1);
      else free[i] = { start: start + size, size: free[i].size - size };
      return start;
    },
    give(start: number, size: number) {
      let i = free.findIndex((f) => f.start > start);
      if (i < 0) i = free.length;
      free.splice(i, 0, { start, size });
      if (i + 1 < free.length && start + size === free[i + 1].start) free.splice(i, 2, { start, size: size + free[i + 1].size });
      if (i > 0 && free[i - 1].start + free[i - 1].size === start) free.splice(i - 1, 2, { start: free[i - 1].start, size: free[i - 1].size + free[i].size });
    },
    grow(to: number) { this.give(capacity, to - capacity); capacity = to; },
    largest: () => free.reduce((m, f) => Math.max(m, f.size), 0),
  };
}

/** Room for each chunk of a view where the land is steepest. A view of plains takes 3,400 corners and 16,000 indices a chunk; of the four steepest of 1,600 places in the first world,
 *  cliffs (relief.ts) and all, 10,000 and 41,000; and a sixth more lies in gaps too small for the next. 44 bytes a corner and 4 an index, here and again on the card. */
const CHUNK_VERTICES = 12_000, CHUNK_INDICES = 49_000;
/** A phone or a tablet, whose page is ended for what it holds, starts with what most mountains take, and grows once in the steepest: 24 MB and not 36 where it sees two chunks each
 *  way, 40 and not 59 for three, 60 and not 88 for four. So does whatever else sees no more than two. */
const LEAN_RADIUS = 2, LEAN_VERTICES = 8_000, LEAN_INDICES = 35_000;
/** Buffers for a view of `radius` chunks each way and the ring it keeps behind the player: growing them later copies and
 *  sends all of the land again, a tenth of a second in the middle of a walk. */
export const roomForView = (radius: number, touch = false) => { const n = (2 * radius + 3) ** 2, lean = touch || radius <= LEAN_RADIUS; return { vertices: n * (lean ? LEAN_VERTICES : CHUNK_VERTICES), indices: n * (lean ? LEAN_INDICES : CHUNK_INDICES) }; };

/** Room for an edit to add a few faces without moving the chunk. */
const roomFor = (n: number) => Math.ceil((n + 96) / 64) * 64;

const _view = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _eye = new THREE.Vector3();
const nearer = (a: Chunk, b: Chunk) => a.order - b.order;

/** A chunk's place in the buffers, and how many of its indices are drawn: `surface` of them without the caves, and `count` while
 *  the model over its blocks is not here. */
interface Chunk {
  cx: number; cz: number; vertex: number; vertexRoom: number; index: number; indexRoom: number; count: number; drawn: number; surface: number;
  /** Its cliffs lie after its own corners and its own indices: `own` corners and `cliff` indices on, `cliffs` of them. `plain` of the surface is drawn beside them. */
  own: number; plain: number; cliff: number; cliffs: number;
  sphere: THREE.Sphere; order: number;
}
/** What both renderers read the ranges from, which three's types leave out. */
interface Ranges {
  _matricesTexture: THREE.Texture<{ data: Float32Array }>;
  _indirectTexture: THREE.Texture;
  _multiDrawStarts: Int32Array; _multiDrawCounts: Int32Array; _multiDrawCount: number; _multiDrawBytesPerElement: number;
  _mergedDrawStarts: Int32Array; _mergedDrawCounts: Int32Array; _mergedDrawInstanceCounts: Int32Array; _mergedDrawCount: number;
  _updateDrawParameters(camera: THREE.Camera): void;
}
const Batch = THREE.BatchedMesh as unknown as new (...of: ConstructorParameters<typeof THREE.BatchedMesh>) => THREE.BatchedMesh & Ranges;

export class LandMesh extends Batch {
  /** Every range lies where its corners say (render/fewLookUps.ts). */
  readonly standsStill = true;
  readonly chunks = new Map<string, Chunk>();
  /** The glass of the chunks that have any: seen through, so drawn after what lies behind it, the water too, each a mesh of its own. */
  readonly panes = new Map<string, THREE.Mesh>();
  /** Rings of chunks round the eye whose cliffs are drawn as they are cut (relief.ts). */
  cliffRings = 4;
  private seen: Chunk[] = [];
  private under = false;
  private eyeCx = 0;
  private eyeCz = 0;
  private vertexCapacity = 0;
  private indexCapacity = 0;
  private vertexSpace: Space;
  private indexSpace: Space;

  /** `vertices` and `indices`: the room to start with. */
  constructor(material: THREE.Material, vertices = 160_000, indices = 640_000) {
    super(MAX_RANGES, 3, 3, material);
    this.name = 'land';
    this.castShadow = true;
    this.receiveShadow = true;
    // The object is every chunk; each range is culled on its own below.
    this.frustumCulled = false;
    this.matrixAutoUpdate = false;
    // One draw order for every camera: item 0's identity for all of them, so no camera's order is another's.
    this.perObjectFrustumCulled = false;
    this.sortObjects = false;
    new THREE.Matrix4().toArray(this._matricesTexture.image.data, 0);
    this._matricesTexture.needsUpdate = true;
    this._indirectTexture.needsUpdate = true;
    this.build(vertices, indices);
    this.vertexSpace = createSpace(vertices);
    this.indexSpace = createSpace(indices);
  }

  /** The shared buffers, holding what the ones before them held. A new geometry, since the renderers keep what they made of
   *  the old one's attributes. */
  private build(vertices: number, indices: number) {
    const old = this.geometry;
    const geometry = new THREE.BufferGeometry();
    for (const [name, size, key] of LAYOUT) {
      const Kind = key === 'uvs' && globalThis.Float16Array ? Float16Array : Float32Array;
      const array = new Kind(vertices * size);
      if (this.vertexCapacity) array.set((old.getAttribute(name) as THREE.BufferAttribute).array);
      geometry.setAttribute(name, new THREE.BufferAttribute(array as THREE.TypedArray, size)); // its types know no half floats
    }
    const index = new Uint32Array(indices);
    if (old.index) index.set(old.index.array);
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    old.dispose();
    this.geometry = geometry;
    this.vertexCapacity = vertices;
    this.indexCapacity = indices;
  }

  /** Room for a chunk. Where it has none both buffers are made half as large again at once: each time is a stop, and the two run out within a few steps of each other. */
  private room(vertices: number, indices: number) {
    let vertex = this.vertexSpace.take(vertices), index = this.indexSpace.take(indices);
    while (vertex < 0 || index < 0) {
      const v = Math.max(Math.ceil(this.vertexCapacity * 1.5), this.vertexCapacity + vertices), i = Math.max(Math.ceil(this.indexCapacity * 1.5), this.indexCapacity + indices);
      this.build(v, i);
      this.vertexSpace.grow(v);
      this.indexSpace.grow(i);
      if (vertex < 0) vertex = this.vertexSpace.take(vertices);
      if (index < 0) index = this.indexSpace.take(indices);
    }
    return { vertex, index };
  }

  /** Chunk (cx, cz)'s mesh as the worker sent it (world/chunkPayload.js), in place of the one it had. */
  setChunk(cx: number, cz: number, mesh: ChunkMesh) {
    const key = `${cx}_${cz}`;
    const { cliffs } = mesh, own = mesh.positions.length / 3, first = mesh.indices.length;
    const vertices = own + (cliffs ? cliffs.positions.length / 3 : 0);
    const indices = first + (cliffs?.indices.length ?? 0);
    let c = this.chunks.get(key);
    if (c && (vertices > c.vertexRoom || indices > c.indexRoom)) { this.dropChunk(key); c = undefined; }
    if (!c) {
      const vertexRoom = roomFor(vertices), indexRoom = roomFor(indices);
      const { vertex, index } = this.room(vertexRoom, indexRoom);
      c = { cx, cz, vertex, vertexRoom, index, indexRoom, count: 0, drawn: 0, surface: 0, own: 0, plain: 0, cliff: 0, cliffs: 0, sphere: new THREE.Sphere(), order: 0 };
      this.chunks.set(key, c);
    }
    const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
    for (const [name, size, from] of LAYOUT) {
      const attribute = this.geometry.getAttribute(name) as THREE.BufferAttribute;
      const at = c.vertex * size;
      attribute.array.set(mesh[from], at);
      if (cliffs) attribute.array.set(cliffs[from], at + own * size);
      if (name === 'position') for (let i = at, end = at + vertices * 3; i < end; i += 3) { attribute.array[i] += x0; attribute.array[i + 2] += z0; }
      attribute.addUpdateRange(at, vertices * size);
      attribute.needsUpdate = true;
    }
    const index = this.geometry.index as THREE.BufferAttribute; // build() gives every geometry one
    for (let i = 0; i < first; i++) index.array[c.index + i] = mesh.indices[i] + c.vertex;
    if (cliffs) {
      for (let i = 0; i < cliffs.surface.length; i++) index.array[c.index + i] = cliffs.surface[i] + c.vertex;
      for (let i = first; i < indices; i++) index.array[c.index + i] = cliffs.indices[i - first] + c.vertex + own;
    }
    index.addUpdateRange(c.index, indices);
    index.needsUpdate = true;
    c.count = mesh.glassFrom;
    c.surface = mesh.surfaceIndexCount;
    c.drawn = mesh.drawnIndexCount;
    c.own = own; c.plain = cliffs?.plain ?? 0; c.cliff = first; c.cliffs = indices - first;
    const [x, y, z, r] = mesh.sphere;
    c.sphere.center.set(x + x0, y, z + z0);
    c.sphere.radius = r;
    this.glaze(key, mesh, x0, z0);
  }

  private glaze(key: string, { positions, normals, uvs, indices, glassFrom }: ChunkMesh, x0: number, z0: number) {
    this.unglaze(key);
    if (glassFrom >= indices.length) return;
    // Its corners are its own (smoothChunk.ts withGlass), and lie together.
    const index = Uint32Array.from(indices.subarray(glassFrom)), from = index.reduce((a, b) => Math.min(a, b)), to = index.reduce((a, b) => Math.max(a, b)) + 1;
    const geometry = new THREE.BufferGeometry(), put = (name: string, array: THREE.TypedArray, size: number) => geometry.setAttribute(name, new THREE.BufferAttribute(array, size));
    put('position', positions.slice(from * 3, to * 3), 3);
    put('normal', normals.slice(from * 3, to * 3), 3);
    put('uv', Float32Array.from(uvs.subarray(from * 2, to * 2)), 2);
    geometry.setIndex(new THREE.BufferAttribute(index.map((v) => v - from), 1));
    const pane = new THREE.Mesh(geometry, paneMaterial());
    pane.position.set(x0, 0, z0);
    pane.name = 'panes';
    pane.renderOrder = 1.1; // the water is laid at 1 out of a picture of what is solid (render/WaterSurface.tsx), and took every pane before it away
    pane.raycast = () => {};
    this.panes.set(key, pane);
    this.add(pane);
  }
  private unglaze(key: string) {
    const pane = this.panes.get(key);
    if (!pane) return;
    this.remove(pane);
    pane.geometry.dispose();
    pane.dispose();
    this.panes.delete(key);
  }

  /** The same chunk in another light: ore was struck or a lantern hung near it. */
  relight(key: string, mesh: Pick<ChunkMesh, 'normals' | 'ao' | 'colors' | 'cliffs'>) {
    const c = this.chunks.get(key);
    if (!c) return;
    for (const [name, size, from] of LAYOUT) {
      if (from === 'positions' || from === 'uvs') continue;
      const attribute = this.geometry.getAttribute(name) as THREE.BufferAttribute;
      attribute.array.set(mesh[from], c.vertex * size);
      attribute.addUpdateRange(c.vertex * size, mesh[from].length);
      if (c.cliffs && mesh.cliffs) { const at = (c.vertex + c.own) * size; attribute.array.set(mesh.cliffs[from], at); attribute.addUpdateRange(at, mesh.cliffs[from].length); }
      attribute.needsUpdate = true;
    }
  }

  /** Puts back in `mesh`, a standing chunk's, what setChunk and relight wrote of it: whoever draws it next needs it, and it is held nowhere else (land.ts). */
  handBack(key: string, mesh: Pick<ChunkMesh, 'positions' | 'normals' | 'uvs' | 'ao' | 'colors' | 'cliffs'>) {
    const c = this.chunks.get(key), vertices = mesh.positions.length / 3;
    if (!c) return;
    const index = (this.geometry.index as THREE.BufferAttribute).array, least = (from: number, count: number, over: number) => Uint32Array.from(index.subarray(from, from + count), (v) => v - over);
    const corners = c.cliffs ? least(c.index + c.cliff, c.cliffs, c.vertex + c.own) : null, last = corners ? c.own + corners.reduce((a, b) => Math.max(a, b)) + 1 : 0, cliffs = {} as Cliffs;
    for (const [name, size, from] of LAYOUT) {
      const { array } = this.geometry.getAttribute(name) as THREE.BufferAttribute;
      if (from !== 'positions') mesh[from] = array.slice(c.vertex * size, (c.vertex + vertices) * size) as Float32Array;
      if (corners) cliffs[from] = array.slice((c.vertex + c.own) * size, (c.vertex + last) * size) as Float32Array;
    }
    if (!corners) return;
    for (let i = 0, p = cliffs.positions; i < p.length; i += 3) { p[i] -= c.cx * CHUNK_SIZE; p[i + 2] -= c.cz * CHUNK_SIZE; }
    mesh.cliffs = { ...cliffs, indices: corners, surface: least(c.index, c.surface, c.vertex), plain: c.plain };
  }

  dropChunk(key: string) {
    const c = this.chunks.get(key);
    if (!c) return;
    this.vertexSpace.give(c.vertex, c.vertexRoom);
    this.indexSpace.give(c.index, c.indexRoom);
    this.chunks.delete(key);
    this.unglaze(key);
  }

  /**
   * Where the eye is, which decides whose caves are drawn: every chunk's with rock over the eye (`under`), else those
   * CAVE_RINGS round it. A cave's faces are the ones no open sky reaches (world/caveCull.js), four fifths of the land.
   */
  look(cx: number, cz: number, under: boolean) {
    this.eyeCx = cx;
    this.eyeCz = cz;
    this.under = under;
  }

  /** The ranges `camera` draws, front to back. The sun sees no cave: what covers it is drawn into its map already. */
  override _updateDrawParameters(camera: THREE.Camera) {
    const sun = 'isOrthographicCamera' in camera;
    _frustum.setFromProjectionMatrix(_view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    _eye.setFromMatrixPosition(camera.matrixWorld);
    const { seen } = this;
    seen.length = 0;
    for (const c of this.chunks.values()) {
      if (!_frustum.intersectsSphere(c.sphere)) continue;
      c.order = sun ? 0 : c.sphere.center.distanceToSquared(_eye);
      seen.push(c);
    }
    if (!sun) seen.sort(nearer);
    const bytes = Uint32Array.BYTES_PER_ELEMENT;
    let n = 0;
    const draw = (from: number, count: number) => {
      if (count <= 0 || n === MAX_RANGES) return;
      this._multiDrawStarts[n] = this._mergedDrawStarts[n] = from * bytes;
      this._multiDrawCounts[n] = this._mergedDrawCounts[n] = count;
      this._mergedDrawInstanceCounts[n] = 1;
      n += 1;
    };
    for (const c of seen) {
      const away = Math.max(Math.abs(c.cx - this.eyeCx), Math.abs(c.cz - this.eyeCz)), close = !sun && (this.under || away <= CAVE_RINGS);
      const to = close ? (clothes.on || _eye.y < clothes.from ? c.drawn : c.count) : c.surface;
      if (!c.cliffs || away > this.cliffRings) { draw(c.index, to); continue; }
      draw(c.index, c.plain); draw(c.index + c.cliff, c.cliffs); draw(c.index + c.surface, to - c.surface);
    }
    this._multiDrawCount = this._mergedDrawCount = n;
    this._multiDrawBytesPerElement = bytes;
  }

  // WebGPURenderer asks for the ranges from inside the material (three's nodes/accessors/Batch.js), after any shadow map the
  // draw waited for, and only where it sees the object changed: this texture's version is what it looks at.
  override onBeforeRender() { this._indirectTexture.needsUpdate = true; }
  override onBeforeShadow() { this._indirectTexture.needsUpdate = true; }

  /** Nothing picks the land by its triangles here: every ray is Rapier's or the ground index's. */
  override raycast() {}
}
