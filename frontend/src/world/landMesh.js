// landMesh.js — the land of every standing chunk as one drawn object. A chunk used to be a mesh of its own, and three's
// renderer prepares each mesh in JavaScript, once for the view and once for every sun cascade it falls in: some 250 of the
// 480 draws a frame made, and most of the main thread's frame. Here every chunk's vertices lie in one shared set of buffers
// and the object draws a range for each chunk a camera sees, which costs the renderer one object a pass.
//
// It is a THREE.BatchedMesh to the renderers, for the one thing they give no other mesh: many index ranges from one object
// (three r188, WebGPUBackend.draw and WebGLRenderer.renderBufferDirect). Its own bookkeeping is not used. It gives each item
// a matrix, where the chunks' vertices are written in world metres and share the identity; and it hands out buffer space it
// takes back only by repacking everything, where chunks come and go for as long as the player walks.
import * as THREE from 'three';
import { CHUNK_SIZE } from './chunkLayout.js';

const MAX_RANGES = 512;
/** Rings of chunks round the camera whose caves are drawn from outside: past them, 48 m off, a cave mouth is small. */
const CAVE_RINGS = 3;
/** @type {[string, number, string][]} */
const LAYOUT = [['position', 3, 'positions'], ['normal', 3, 'normals'], ['uv', 2, 'uvs'], ['color', 3, 'colors'], ['aAO', 1, 'ao']];

/** Space in a buffer of `capacity` items, handed out first fit and joined up again as it comes back. */
export function createSpace(capacity) {
  let free = [{ start: 0, size: capacity }];
  return {
    /** The start of `size` free items, or -1. */
    take(size) {
      const i = free.findIndex((f) => f.size >= size);
      if (i < 0) return -1;
      const { start } = free[i];
      if (free[i].size === size) free.splice(i, 1);
      else free[i] = { start: start + size, size: free[i].size - size };
      return start;
    },
    give(start, size) {
      let i = free.findIndex((f) => f.start > start);
      if (i < 0) i = free.length;
      free.splice(i, 0, { start, size });
      if (i + 1 < free.length && start + size === free[i + 1].start) free.splice(i, 2, { start, size: size + free[i + 1].size });
      if (i > 0 && free[i - 1].start + free[i - 1].size === start) free.splice(i - 1, 2, { start: free[i - 1].start, size: free[i - 1].size + free[i].size });
    },
    grow(to) { this.give(capacity, to - capacity); capacity = to; },
    largest: () => free.reduce((m, f) => Math.max(m, f.size), 0),
  };
}

/** What a chunk takes on the whole, its room for edits included: of the land's chunks measured, 3,000 and 14,000. */
const CHUNK_VERTICES = 3_400;
const CHUNK_INDICES = 16_000;
/** Buffers for a view of `radius` chunks each way and the ring it keeps behind the player: growing them later copies and
 *  sends all of the land again, a tenth of a second in the middle of a walk. */
export const roomForView = (radius) => { const n = (2 * radius + 3) ** 2; return { vertices: n * CHUNK_VERTICES, indices: n * CHUNK_INDICES }; };

/** Room for an edit to add a few faces without moving the chunk. */
const roomFor = (n) => Math.ceil((n + 96) / 64) * 64;

const _view = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _eye = new THREE.Vector3();
const nearer = (a, b) => a.order - b.order;

// Untyped: three's types leave out the fields both renderers read the ranges from.
/** @type {any} */
const Batch = THREE.BatchedMesh;

export class LandMesh extends Batch {
  /** @param {THREE.Material} material  @param {number} vertices  @param {number} indices room to start with */
  constructor(material, vertices = 160_000, indices = 640_000) {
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
    this.chunks = new Map();
    this.seen = [];
    this.under = false;
    this.eyeCx = 0;
    this.eyeCz = 0;
    this.build(vertices, indices);
    this.vertexSpace = createSpace(vertices);
    this.indexSpace = createSpace(indices);
  }

  /** The shared buffers, holding what the ones before them held. A new geometry, since the renderers keep what they made of
   *  the old one's attributes. */
  build(vertices, indices) {
    const old = this.geometry;
    const geometry = new THREE.BufferGeometry();
    for (const [name, size, key] of LAYOUT) {
      /** @type {any} */
      const Kind = key === 'uvs' && globalThis.Float16Array ? globalThis.Float16Array : Float32Array;
      const array = new Kind(vertices * size);
      if (this.vertexCapacity) array.set(old.getAttribute(name).array);
      geometry.setAttribute(name, new THREE.BufferAttribute(array, size));
    }
    const index = new Uint32Array(indices);
    if (this.indexCapacity) index.set(old.getIndex().array);
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    old.dispose();
    this.geometry = geometry;
    this.vertexCapacity = vertices;
    this.indexCapacity = indices;
  }

  /** `n` items of `space`, the buffers made half as large again until they fit. */
  room(space, n, isIndex) {
    let at = space.take(n);
    while (at < 0) {
      const now = isIndex ? this.indexCapacity : this.vertexCapacity;
      const to = Math.max(Math.ceil(now * 1.5), now + n);
      this.build(isIndex ? this.vertexCapacity : to, isIndex ? to : this.indexCapacity);
      space.grow(to);
      at = space.take(n);
    }
    return at;
  }

  /** Chunk (cx, cz)'s mesh as the worker sent it (world/chunkPayload.js), in place of the one it had. */
  setChunk(cx, cz, mesh) {
    const key = `${cx}_${cz}`;
    const vertices = mesh.positions.length / 3;
    const indices = mesh.indices.length;
    let c = this.chunks.get(key);
    if (c && (vertices > c.vertexRoom || indices > c.indexRoom)) { this.dropChunk(key); c = null; }
    if (!c) {
      c = { cx, cz, vertexRoom: roomFor(vertices), indexRoom: roomFor(indices), sphere: new THREE.Sphere(), order: 0 };
      c.vertex = this.room(this.vertexSpace, c.vertexRoom, false);
      c.index = this.room(this.indexSpace, c.indexRoom, true);
      this.chunks.set(key, c);
    }
    const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
    for (const [name, size, from] of LAYOUT) {
      const attribute = /** @type {THREE.BufferAttribute} */ (this.geometry.getAttribute(name));
      const at = c.vertex * size;
      attribute.array.set(mesh[from], at);
      if (name === 'position') for (let i = at, end = at + vertices * 3; i < end; i += 3) { attribute.array[i] += x0; attribute.array[i + 2] += z0; }
      attribute.addUpdateRange(at, vertices * size);
      attribute.needsUpdate = true;
    }
    const index = this.geometry.getIndex();
    for (let i = 0; i < indices; i++) index.array[c.index + i] = mesh.indices[i] + c.vertex;
    index.addUpdateRange(c.index, indices);
    index.needsUpdate = true;
    c.count = indices;
    c.surface = mesh.surfaceIndexCount;
    const [x, y, z, r] = mesh.sphere;
    c.sphere.center.set(x + x0, y, z + z0);
    c.sphere.radius = r;
  }

  dropChunk(key) {
    const c = this.chunks.get(key);
    if (!c) return;
    this.vertexSpace.give(c.vertex, c.vertexRoom);
    this.indexSpace.give(c.index, c.indexRoom);
    this.chunks.delete(key);
  }

  /**
   * Where the eye is, which decides whose caves are drawn: every chunk's with rock over the eye (`under`), else those
   * CAVE_RINGS round it. A cave's faces are the ones no open sky reaches (world/caveCull.js), four fifths of the land.
   */
  look(cx, cz, under) {
    this.eyeCx = cx;
    this.eyeCz = cz;
    this.under = under;
  }

  /** The ranges `camera` draws, front to back. The sun sees no cave: what covers it is drawn into its map already. */
  _updateDrawParameters(camera) {
    const sun = camera.isOrthographicCamera === true;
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
    const bytes = this.geometry.getIndex().array.BYTES_PER_ELEMENT;
    let n = 0;
    for (const c of seen) {
      const caves = !sun && (this.under || Math.max(Math.abs(c.cx - this.eyeCx), Math.abs(c.cz - this.eyeCz)) <= CAVE_RINGS);
      const count = caves ? c.count : c.surface;
      if (!count || n === MAX_RANGES) continue;
      this._multiDrawStarts[n] = this._mergedDrawStarts[n] = c.index * bytes;
      this._multiDrawCounts[n] = this._mergedDrawCounts[n] = count;
      this._mergedDrawInstanceCounts[n] = 1;
      n += 1;
    }
    this._multiDrawCount = this._mergedDrawCount = n;
    this._multiDrawBytesPerElement = bytes;
  }

  // WebGPURenderer asks for the ranges from inside the material (three's nodes/accessors/Batch.js), after any shadow map the
  // draw waited for, and only where it sees the object changed: this texture's version is what it looks at. WebGLRenderer
  // has the ranges here.
  onBeforeRender(renderer, scene, camera) {
    if (renderer.isWebGPURenderer) this._indirectTexture.needsUpdate = true;
    else this._updateDrawParameters(camera);
  }

  onBeforeShadow(renderer, object, camera, shadowCamera) {
    if (renderer.isWebGPURenderer) this._indirectTexture.needsUpdate = true;
    else this._updateDrawParameters(shadowCamera);
  }

  /** Nothing picks the land by its triangles here: every ray is Rapier's or the ground index's. */
  raycast() {}
}
