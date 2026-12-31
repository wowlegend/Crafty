// The ground of a world that a server leads (src/open/land.ts) is the one a page draws there: monsters and strangers stand on both.
import { expect, it } from 'vitest';
import { openWorld } from '../_support/openWorld.js';

it.each([['made before mountains were carved', 20260], ['made since', 20260 + 2 ** 32]])('a page stands on the ground that the server walks its monsters on, in a world %s', async (_, seed) => {
  const v = await openWorld(['cy'], { seed }), S = v.cy.S(), { surfaceBlockAt } = v.cy.page.game.climate;
  const off = [];
  for (let x = -1500; x <= 1500; x += 50) for (let z = -1500; z <= 1500; z += 50) { const d = Math.abs(surfaceBlockAt(x, z).groundY - v.server.ground(x, z)); if (d > 0.01) off.push([x, z, d]); }
  expect(off.slice(0, 5), `${off.length} places of 3721 are not the server's`).toEqual([]);
  expect([S.worldSeed, S.ringAt, S.cavesShut]).toEqual([seed, v.server.S().ringAt, v.server.S().cavesShut]);
  v.end();
}, 120_000);
