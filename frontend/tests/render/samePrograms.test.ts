import { describe, it, expect } from 'vitest';
import { asKept, countedAnew, inOneOrder } from '../../src/render/samePrograms.ts';

describe('a program is the same text on every visit', () => {
  it('its numbers do not carry what two browsers disagree on', () => {
    expect(asKept(-4.530495168499705)).toBe(asKept(-4.530495168499706));
    for (const v of [0.1, 3, 1e-9, 16777215, -43758.5453]) expect(Math.fround(asKept(v))).toBe(Math.fround(v));
  });
  it('its functions are counted within it', () => {
    expect(countedAnew('fn fn142(a) { return fn7(a); } fn142(fn7(1)) tsl_fn9')).toBe('fn fn0(a) { return fn1(a); } fn0(fn1(1)) tsl_fn9');
  });
  it('what a frame shares lies in one order, whichever material was built first', () => {
    const u = (id: number, name?: string) => ({ nodeUniform: { node: { id, name } } });
    const camera = [u(90, 'cameraWorldMatrix'), u(70, 'cameraPosition')], sun = [u(12), u(80)];
    const ids = (l: ReturnType<typeof u>[]) => inOneOrder(l).map((x) => x.nodeUniform.node.id);
    expect(ids([...sun, ...camera])).toEqual([70, 90, 12, 80]);
    expect(ids([camera[0]!, sun[1]!, camera[1]!, sun[0]!])).toEqual([70, 90, 12, 80]);
  });
});
