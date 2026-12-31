// The Isleback's back as whoever stands there plays it: what it gives once a visit, and where friends see them.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { deeds } from '../../src/game/playerDeeds.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { seedClimate } from '../../src/world/climate.ts';
import { attachIsle, fromIsle, heightOf, isle, isleGround, islebackLive, shapeIsle, stepIsle } from '../../src/world/islebackHere.ts';
import { shapeOf } from '../../src/world/islebackShape.ts';
import { visitAt } from '../../src/world/islebackWay.ts';
import type { Shared } from '../../src/missions/secrets/kind.ts';
import { makeIsle } from '../../src/missions/secrets/isle.ts';

const at = vi.hoisted(() => ({ id: 0, x: 0, y: 0, z: 0, alive: true }));
vi.mock('../../src/net/players.ts', async (load) => ({ ...await load<object>(), me: () => at }));

it('gives its gold and its lesson once a visit, also when the page is opened again up there, and keeps its rider in one place for a friend', async () => {
  await RAPIER.init(); seedClimate(12345);
  const raw = gunzipSync(readFileSync(new URL('../../src/world/range/isleback-body.bin', import.meta.url)));
  shapeIsle(shapeOf(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)));
  const body = attachIsle(new RAPIER.World({ x: 0, y: 0, z: 0 }), RAPIER), { at: over } = visitAt(1775)!, S = () => useGameStore.getState();
  body.want();
  let frame = 0;
  const swims = (t: number) => { islebackLive.clock = over + t; stepIsle(++frame, 1 / 60); }, spot = { x: -8.5, z: 11 };
  const stands = () => { const p = fromIsle({ ...spot, y: heightOf(isleGround()!, spot)! }, new Vector3()); Object.assign(at, { x: p.x, y: p.y + 1.62, z: p.z }); deeds.grounded = true; };
  const opened = () => makeIsle({ say() {}, sound() {}, once: () => true, away: () => 1e9, found: () => 0, later() {} } as unknown as Shared, []);
  swims(0); stands();
  let back = opened();
  back.tick();
  expect(back.offer()).toBe('secret.isle.tree');
  const coins = S().coins;
  back.use();
  expect(back.offer()).toBeNull();
  const place = back.deck()!.deckPlace()!;
  swims(150); stands();
  expect(isle.place.length(), 'far from the village by now').toBeGreaterThan(200);
  const now = back.deck()!.deckPlace()!, there = back.deck()!.onShip(now, new Vector3());
  expect(Math.hypot(now.x - place.x, now.y - place.y, now.z - place.z)).toBeLessThan(0.01);
  expect(Math.hypot(there.x - at.x, there.y + 1.62 - at.y, there.z - at.z)).toBeLessThan(0.01);
  back = opened();
  back.tick();
  expect([back.on(), back.offer(), S().travelGear.isle, S().coins - coins]).toEqual([true, null, 1, 60]);
  body.remove(); islebackLive.clock = null;
});
