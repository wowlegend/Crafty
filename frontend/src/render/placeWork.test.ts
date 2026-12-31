import { expect, test } from 'vitest';
import { Matrix4 } from 'three';
import { work } from './placeWork.ts';
import { villageGround } from './villageGround.ts';
import { fireLight, mergeVillage, villageLights } from './villageLaid.ts';
import type { Sent } from './placeFile.ts';

test('the village\'s ways lie on the heights the page answers with, each where it was asked', async () => {
  const slope = (x: number, z: number) => 60 + x * 0.05 - z * 0.03, top = 61;
  const at = await work({ id: 1, type: 'waysAt' }) as Float32Array;
  expect(at.length).toBeGreaterThan(1000);
  const heights = Float32Array.from({ length: at.length / 2 }, (_, i) => slope(at[i * 2]!, at[i * 2 + 1]!));
  const lamp = { kind: 'lamp' as const, at: new Matrix4().makeTranslation(6, 61, 6).toArray() };
  const made = await work({ id: 2, type: 'ways', heights, things: [lamp], top }) as Sent;
  const whole = mergeVillage(villageGround(slope), villageLights([{ kind: lamp.kind, matrix: new Matrix4().fromArray(lamp.at) }]), fireLight(top));
  expect([...made.index!]).toEqual([...whole.index!.array]);
  const mine = made.attributes.position!.array, theirs = whole.getAttribute('position').array;
  expect(mine.length).toBe(theirs.length);
  expect(Math.max(...Array.from(mine, (v, i) => Math.abs(v - theirs[i]!)))).toBeLessThan(1e-3);
});
