import { expect, it } from 'vitest';
import { receive } from '../../render/placeFile.ts';
import { islandGreen, riftShapes } from './rock.ts';

it('goes in a message as it was made, and still knows which of its green is for every distance', () => {
  const { drift, ...sent } = structuredClone(riftShapes()), green = receive(sent.green), was = islandGreen();
  expect(green.userData.stay).toBe(was.userData.stay);
  expect(green.getAttribute('position').array).toEqual(was.getAttribute('position').array);
  for (const g of [...Object.values(sent), ...drift.flatMap((d) => [d.stone, d.green])]) expect(g.attributes.position!.array.length).toBeGreaterThan(0);
});
