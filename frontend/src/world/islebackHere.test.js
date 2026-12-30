import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { shapeOf } from './islebackShape.ts';
import { backOf, heightOf } from './islebackHere.ts';
import { LIP } from './islebackWay.ts';

vi.mock('../store/useGameStore.tsx', () => ({ useGameStore: { getState: () => ({}) } }));

it('its back is ground from the lip of the pond to the house, the trees\' leaves are not, and it is no heavier than a mission\'s hall', () => {
  const raw = gunzipSync(readFileSync(new URL('./range/isleback-body.bin', import.meta.url))), g = shapeOf(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), back = backOf(g);
  expect(g).toBeInstanceOf(THREE.BufferGeometry);
  expect(String([back.corners.length / 3, 'triangles', [[3.5, 3.5], [-5.5, -9], [LIP.x, LIP.z], [-24, 11], [-20, 10], [-16, 9], [-12, 8], [-8.5, 13], [7.5, -14], [0, 20], [20, 0], [-26, 0], [0, -40], [0, -50]].map(([x, z]) => `${x},${z}: ${heightOf(back, { x, z })?.toFixed(1)}`).join(" | ")])).toBe("");
});
