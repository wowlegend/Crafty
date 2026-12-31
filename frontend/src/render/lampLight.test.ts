import { expect, it } from 'vitest';
import { DataUtils, Vector3 } from 'three';
import { groundPicture, paintLampGround } from './lampLight.ts';

const at = (x: number, z: number, k: 0 | 1) => { const { data, texels, wide } = groundPicture, i = Math.floor((x / wide + 0.5) * texels), j = Math.floor((z / wide + 0.5) * texels); return DataUtils.fromHalfFloat(data[(i + j * texels) * 2 + k]!); };

it('lights the ground under a lantern and by the fire, each apart, as far as they reach and as low as it lies', () => {
  const lamp = { p: new Vector3(10, 63, -6), reach: 7, power: 1.5 }, fire = { p: new Vector3(0, 62, 0), reach: 15, power: 1.7 };
  paintLampGround([lamp], fire, () => 60, 60);
  expect(at(10, -6, 0)).toBeGreaterThan(0.2);
  expect(at(10, -6, 0)).toBeGreaterThan(at(13, -6, 0) * 1.5);
  expect(at(18, -6, 0)).toBe(0);
  expect(at(0, 0, 0)).toBe(0);
  expect(at(0, 2, 1)).toBeGreaterThan(at(0, 9, 1));
  const level = at(10, -6, 0);
  paintLampGround([lamp], null, (x) => (x > 5 ? 57 : 60), 60);
  expect(at(10, -6, 0), 'a hollow under it').toBeLessThan(level);
  expect(at(0, 2, 1), 'the fire is out of it').toBe(0);
});
