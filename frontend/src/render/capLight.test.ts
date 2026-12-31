import { expect, it } from 'vitest';
import { capsToLight } from './CapLight.tsx';
import type { StandingCap } from '../world/capsNear.ts';

const cap = (x: number, kind: StandingCap['kind'] = 'bigcap'): StandingCap => ({ kind, shape: 0, x, y: 0, z: 0, top: 8, wide: 3, deep: 2 });

it('lights the two nearest tall mushrooms, each by the same light when they change places', () => {
  const caps = [cap(-5), cap(4), cap(20), cap(1, 'stool'), cap(90)], [a, b, c] = caps as [StandingCap, StandingCap, StandingCap];
  expect(capsToLight(caps, { x: 0, z: 0 }, [null, null])).toEqual([b, a]);
  expect(capsToLight(caps, { x: -3, z: 0 }, [b, a])).toEqual([b, a]);
  // The land is read again: the same mushrooms, new objects.
  expect(capsToLight(caps.map((s) => ({ ...s })), { x: 0, z: 0 }, [b, a])).toEqual([b, a]);
  expect(capsToLight(caps, { x: 16, z: 0 }, [a, b])).toEqual([c, b]);
  expect(capsToLight(caps, { x: 60, z: 0 }, [b])).toEqual([caps[4]]);
});
