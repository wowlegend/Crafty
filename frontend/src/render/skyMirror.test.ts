import { expect, it } from 'vitest';
import { skyMirrorKeepsUp, skyMirrorNode } from './skyMirror.ts';
import { skyUniforms as u } from './skyDomeNodeMaterial.ts';
import { vec3 } from 'three/tsl';
import { DataUtils, type Color, type DataTexture } from 'three';

const picture = () => { let t: DataTexture | null = null; (skyMirrorNode(vec3(0, 1, 0) as never) as unknown as { traverse(f: (n: { isTextureNode?: boolean; value: DataTexture }) => void): void }).traverse((n) => { if (n.isTextureNode) t = n.value; }); return t!; };
it('the sky in the shine is the hour\'s own, and is worked out again only once that has moved on', () => {
  skyMirrorKeepsUp();
  const t = picture(), { data, width } = t.image as { data: Uint16Array; width: number }, was = t.version, mid = ((width / 2) * width + width / 2) * 4;
  const top = u.topColor.value as unknown as Color;
  expect(DataUtils.fromHalfFloat(data[mid]!)).toBeCloseTo(top.r, 1); // the zenith is in the middle
  skyMirrorKeepsUp();
  expect(t.version).toBe(was);
  top.r += 0.5;
  skyMirrorKeepsUp();
  expect(t.version).toBeGreaterThan(was);
  expect(DataUtils.fromHalfFloat(data[mid]!)).toBeCloseTo(top.r, 1);
});
