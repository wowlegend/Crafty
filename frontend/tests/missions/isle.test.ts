// The Isleback's back as whoever stands there plays it: what it gives once a visit, and where friends see them.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { beforeAll, expect, it, vi } from 'vitest';
import { deeds } from '../../src/game/playerDeeds.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { seedClimate } from '../../src/world/climate.ts';
import { attachIsle, fromIsle, heightOf, isle, isleGround, islebackLive, shapeIsle, stepIsle } from '../../src/world/islebackHere.ts';
import { shapeOf } from '../../src/world/islebackShape.ts';
import { visitAt } from '../../src/world/islebackWay.ts';
import type { Shared } from '../../src/missions/secrets/kind.ts';
import { makeIsle } from '../../src/missions/secrets/isle.ts';
import { makeCarp } from '../../src/missions/secrets/carp.ts';
import { HUB_FOOT_Y } from '../../src/world/hubLayout.ts';

const at = vi.hoisted(() => ({ id: 0, x: 0, y: 0, z: 0, alive: true }));
vi.mock('../../src/net/players.ts', async (load) => ({ ...await load<object>(), me: () => at }));

beforeAll(async () => {
  await RAPIER.init(); seedClimate(12345);
  const raw = gunzipSync(readFileSync(new URL('../../src/world/range/isleback-body.bin', import.meta.url)));
  shapeIsle(shapeOf(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)));
});

it('gives its gold and its lesson once a visit, also when the page is opened again up there, and keeps its rider in one place for a friend', () => {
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

it('takes nobody from beside the fire while a siege marches on it, and does once that is broken', () => {
  const body = attachIsle(new RAPIER.World({ x: 0, y: 0, z: 0 }), RAPIER), { at: over } = visitAt(2 * 1200 + 910)!, said: string[] = [];
  body.want();
  const shared = { say: (key: string) => { said.push(key); }, sound() {}, once: () => true, away: (a: typeof at, b: typeof at) => Math.hypot(a.x - b.x, a.z - b.z), boards: () => true, later() {} } as unknown as Shared;
  Object.assign(at, { x: 0.5, y: HUB_FOOT_Y + 1.6, z: -1 });
  let frame = 1000;
  const taken = (broken: boolean) => {
    useGameStore.setState({ questSpine: { index: 3 } as never, siege: { night: 3, broken } as never });
    const carp = makeCarp(shared), back = makeIsle(shared, []);
    said.length = 0;
    for (let t = -12; t < 4 && !carp.leaping(); t += 0.25) { islebackLive.clock = over + t; stepIsle(++frame, 1 / 60); carp.tick(); back.tick(); }
    return [!!carp.leaping(), said.includes('secret.isle.seen')];
  };
  expect(taken(false)).toEqual([false, false]);
  expect(taken(true)).toEqual([true, true]);
  useGameStore.setState({ siege: null });
  body.remove(); islebackLive.clock = null;
});
