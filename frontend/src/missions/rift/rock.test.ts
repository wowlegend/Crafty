import { expect, it } from 'vitest';
import { receive } from '../../render/placeFile.ts';
import { weld } from '../../render/weld.ts';
import { islandGreen, riftShapes } from './rock.ts';

it('goes in a message as it was made, and still knows which of its green is for every distance', () => {
  const { drift, ...sent } = structuredClone(riftShapes()), green = receive(sent.green), was = islandGreen();
  expect(green.userData.stay).toBe(was.userData.stay);
  expect(green.toNonIndexed().getAttribute('position').array).toEqual(weld(was).toNonIndexed().getAttribute('position').array);
  for (const g of [...Object.values(sent), ...drift.flatMap((d) => [d.stone, d.green])]) expect(g.attributes.position!.array.length).toBeGreaterThan(0);
});
