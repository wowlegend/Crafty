import { expect, it } from 'vitest';
import { capsToLight } from './CapLight.tsx';
import type { Spring } from '../travel/springs.ts';

const cap = (x: number, top = 8): Spring => ({ x, y: 0, z: 0, up: 24, top, wide: 3, deep: 2 });

it('lights the two nearest tall mushrooms, each by the same light when they change places', () => {
  const caps = [cap(-5), cap(4), cap(20), cap(1, 1.2), cap(90)], [a, b, c] = caps as [Spring, Spring, Spring];
  expect(capsToLight(caps, { x: 0, z: 0 }, [null, null])).toEqual([b, a]);
  expect(capsToLight(caps, { x: -3, z: 0 }, [b, a])).toEqual([b, a]);
  // The land is read again: the same mushrooms, new objects.
  expect(capsToLight(caps.map((s) => ({ ...s })), { x: 0, z: 0 }, [b, a])).toEqual([b, a]);
  expect(capsToLight(caps, { x: 16, z: 0 }, [a, b])).toEqual([c, b]);
  expect(capsToLight(caps, { x: 60, z: 0 }, [b])).toEqual([caps[4]]);
});
