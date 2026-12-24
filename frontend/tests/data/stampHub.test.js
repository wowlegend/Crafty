import { it, expect } from 'vitest';
import { stampHub, HEARTH_Y } from '../../src/world/homeAnchor.js';
import { HUB_BUILDINGS } from '../../src/world/hubLayout.js';

const at = (x, y, z) => x + z * 16 + y * 256;
const STONE = 3;

it('a house of the village stands on stone, with no air under it and nothing in it; the ground between the houses is left alone', () => {
  const blocks = new Uint8Array(16 * 16 * 256);
  stampHub(blocks, 0, 0);
  const [x, z] = HUB_BUILDINGS.find((b) => b.kind === 'cabin').pos; // in chunk 0_0
  expect([5, 0, -1].map((down) => blocks[at(x, HEARTH_Y - down, z)])).toEqual([STONE, STONE, 0]);
  expect(blocks[at(0, HEARTH_Y, 0)]).toBe(0);
});
