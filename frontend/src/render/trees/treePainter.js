// What draws a level of a shape. Under WebGPU it is one instanced geometry in the tree material (treeNodeMaterial.js,
// installed by render/webgpuRenderer.js). The WebGL fallback gets these trees plain: the same shapes in three's own
// lambert, a leaf cut out of the first painted layer, no wind and no cross-fade.
import * as THREE from 'three';
import { PiecePool, drawPiece } from '../pieces.ts';
import { drawsPieces } from '../quickDraws.ts';
import { treeGeometry, setCapacity, INSTANCE_FLOATS } from './treeGeometry.js';

let makeNodeMaterials = null;
/** `make({ detail, relief })` answers { body, shadow }: render/webgpuRenderer.js installs it. */
export function setTreeMaterials(make) { makeNodeMaterials = make; }

/** Room a draw starts with; it doubles when full. */
const ROOM = 16;

/** `layers` is leafLayers.js's answer; `textures(layers)` puts them on the card for the node material (foliage.ts). */
export function treePainter(layers, webgpu, textures) {
  if (!webgpu || !makeNodeMaterials) return plainPainter(layers.detail);
  return (drawsPieces ? poolPainter : nodePainter)(textures(layers));
}

/** Every shape and level in one pool, and the whole forest in two meshes: what stands in view, and what casts a shadow. */
export function poolPainter(layers, make = makeNodeMaterials) {
  const { body, shadow } = make(layers);
  const pool = new PiecePool(
    [{ of: Float32Array, stride: 5, parts: [['position', 3, 0], ['uv', 2, 3]] }, { of: Uint8Array, stride: 16, parts: ['facing', 'tint', 'sway', 'skin'].map((name, i) => [name, 4, i * 4]) }],
    { stride: INSTANCE_FLOATS, parts: ['treeAt', 'treeTurn', 'treeLook'].map((name, i) => [name, 4, i * 4]) },
  );
  const stand = pool.mesh(body), cast = pool.mesh(shadow);
  stand.name = 'trees'; cast.name = 'tree-shadows';
  stand.receiveShadow = true; cast.castShadow = true;
  shadow.castsOnly = true;
  const shapes = new Map(); // `${shape}-${level}` -> where it lies in the pool
  return {
    casts: 'apart',
    uniforms: body.uniforms,
    meshes: [stand, cast],
    /** The forest's draws for this frame; `grownOf(shape)` its three levels, or null while they grow. True when a new shape casts. */
    all(draws, grownOf) {
      let n = 0, fresh = false;
      stand.pieces.count = cast.pieces.count = 0;
      for (const d of draws) n += d.count;
      pool.roomFor(n);
      const a = pool.placed;
      let at = 0;
      // The near trees first: what they hide is not shaded.
      for (let level = 0; level < 3; level++) for (const d of draws) {
        if (d.level !== level || d.count === 0) continue;
        const key = `${d.shape}-${level}`;
        let shape = shapes.get(key);
        if (!shape) {
          const grown = grownOf(d.shape)?.[level];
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

function nodePainter(layers) {
  const { body, shadow } = makeNodeMaterials(layers);
  return {
    casts: 'apart',
    uniforms: body.uniforms,
    mesh(grown, isShadow) {
      const mesh = new THREE.Mesh(treeGeometry(grown, ROOM), isShadow ? shadow : body);
      mesh.castShadow = isShadow;
      mesh.receiveShadow = !isShadow;
      return mesh;
    },
    fill(mesh, d) {
      const g = mesh.geometry;
      let { trees } = g.userData;
      if (d.count > trees.count) { setCapacity(g, Math.max(d.count, trees.count * 2)); trees = g.userData.trees; }
      const a = trees.array;
      for (let i = 0; i < d.count; i++) {
        const o = i * INSTANCE_FLOATS, from = d.trees[i].data;
        for (let k = 0; k < INSTANCE_FLOATS - 1; k++) a[o + k] = from[k];
        a[o + INSTANCE_FLOATS - 1] = d.shares[i];
      }
      trees.clearUpdateRanges();
      trees.addUpdateRange(0, d.count * INSTANCE_FLOATS);
      trees.needsUpdate = true;
      g.instanceCount = d.count;
    },
    dispose() { body.dispose(); shadow.dispose(); },
  };
}

function plainPainter(levels) {
  const { width: size } = levels[0], px = levels[0].data.slice(0, size * size * 4);
  for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = 255;
  const map = new THREE.DataTexture(px, size, size);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  const body = new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide });
  const m = new THREE.Matrix4(), lean = new THREE.Matrix4();
  const plainGeometry = (a) => {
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
  return {
    casts: 'itself',
    uniforms: null,
    mesh(grown) {
      const mesh = new THREE.InstancedMesh(plainGeometry(grown), body, ROOM);
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    },
    fill(mesh, d) {
      if (d.count > mesh.instanceMatrix.count) mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(d.count, mesh.instanceMatrix.count * 2) * 16), 16);
      let n = 0;
      for (let i = 0; i < d.count; i++) {
        if (d.shares[i] < 0.5 && d.shares[i] >= -0.5 && d.shares[i] < 0) continue; // the other level draws the larger share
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
}
