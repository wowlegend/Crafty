import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { packIndices, packUvs, packMesh } from './chunkPayload.js';

describe('a chunk\'s arrays in the smallest types that hold them exactly', () => {
  it('indices take 16 bits up to the last vertex WebGL2 can name with them, and 32 past it', () => {
    const last = 65534;
    const small = packIndices(Uint32Array.of(0, 1, last), last + 1);
    expect(small).toBeInstanceOf(Uint16Array);
    expect([...small]).toEqual([0, 1, last]);
    // 65535 is WebGL2's primitive restart: a vertex of that number would never be drawn.
    const big = Uint32Array.of(0, 1, 65535);
    expect(packIndices(big, 65536)).toBe(big);
  });

  it('every tile coordinate a merged face can have survives half floats', () => {
    const uvs = Float32Array.from({ length: 257 }, (_, i) => i);
    const packed = packUvs(uvs);
    expect(packed.BYTES_PER_ELEMENT, 'SETUP: this engine has Float16Array').toBe(2);
    expect([...packed]).toEqual([...uvs]);
  });

  it('the bounding sphere is the one three.js finds', () => {
    let seed = 7;
    const rnd = () => { seed = Math.imul(seed, 48271) % 2147483647; return Math.abs(seed) / 2147483647; };
    const positions = Float32Array.from({ length: 900 }, (_, i) => rnd() * (i % 3 === 1 ? 60 : 16));
    const n = positions.length / 3;
    const { sphere } = packMesh({ positions, normals: positions, colors: positions, uvs: new Float32Array(n * 2), ao: new Float32Array(n), indices: new Uint32Array(3) });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.computeBoundingSphere();
    const { center, radius } = g.boundingSphere;
    expect(sphere).toEqual([center.x, center.y, center.z, radius]);
  });
});
