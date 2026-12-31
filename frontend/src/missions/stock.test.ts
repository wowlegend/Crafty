import { expect, it } from 'vitest';
import { BufferGeometry } from 'three';
import { weld } from '../render/weld.ts';
import { LOADS } from './shapes.ts';
import { pack, stocked, unpack } from './stock.ts';
import { arcs } from './mend/ringShapes.ts';
import { close, far } from './mend/sealShapes.ts';

it('what a worker made is what the page would have made', () => {
  for (const one of [arcs.bell, close, far]) {
    const mine = one(), his = unpack(structuredClone(pack(mine))), same = (a: unknown, b: unknown, at: string): void => {
      if (a instanceof BufferGeometry) {
        const g = b as BufferGeometry;
        const w = weld(a); // corners alike are sent once
        expect(Object.keys(g.attributes), at).toEqual(Object.keys(w.attributes));
        for (const [name, { array }] of Object.entries(w.attributes as BufferGeometry['attributes'] & Record<string, { array: unknown }>)) expect(g.attributes[name]!.array, `${at} ${name}`).toEqual(array);
        expect(g.index?.array, at).toEqual(w.index?.array);
        expect(g.boundingSphere, at).toEqual(w.boundingSphere);
      } else if (Array.isArray(a) || (a && Object.getPrototypeOf(a) === Object.prototype)) for (const [k, v] of Object.entries(a)) same(v, (b as Record<string, unknown>)[k], `${at} ${k}`);
      else expect(b, at).toEqual(a);
    };
    same(mine, his, one.key);
  }
});

it('a load of them is made once each, and all of it can be sent', () => {
  let times = 0;
  const one = stocked('a thing of the test', () => ({ n: ++times }));
  expect([one(), one()]).toEqual([{ n: 1 }, { n: 1 }]);
  const home = LOADS.homeShapes();
  expect(Object.keys(home)).toContain('arc giant');
  expect(Object.keys(structuredClone(home))).toEqual(Object.keys(home));
});
