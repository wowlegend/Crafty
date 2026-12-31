import { expect, it } from 'vitest';
import type { Mob } from '../ecs/entity.ts';
import { registerCreatureTypes } from './creatures.ts';
import { mobEntity } from './mobTypes.ts';
import { Vector3 } from 'three';
import { BEATEN_MS } from './spare.ts';
import { snareTakes } from './allegiance.ts';
import { THREAD_M, inThread } from './threadAim.ts';

const takenNow = (...asked: Parameters<typeof inThread>) => inThread(...asked).find(snareTakes) ?? null;

registerCreatureTypes();
const eye = { x: 0, y: 11.6, z: 0 }, north = { x: 0, y: 0, z: -1 };
let id = 0;
const at = (type: string, x: number, z: number, o: Partial<Mob> = {}): Mob => Object.assign(mobEntity(type, ++id, new Vector3(x, 10.5, z)), o) as Mob;
const weak = (e: Mob) => { e.health = e.maxHealth * 0.2; return e; };

it('the sign and the press ask the same question: one weak enough, in reach of the thread and near the middle of the view', () => {
  const stag = weak(at('aurorel', 0, -(THREAD_M + 1)));
  expect(takenNow([stag], eye, north, 0), 'its near side is in reach').toBe(stag);
  expect(takenNow([weak(at('duskhound', 0, -THREAD_M - 4))], eye, north, 0)).toBe(null);
  expect(takenNow([at('duskhound', 0, -5)], eye, north, 0), 'still strong').toBe(null);
  expect(takenNow([weak(at('duskhound', 5, -5))], eye, north, 0), 'at the edge of the view').toBe(null);
  expect(takenNow([weak(at('duskhound', 5, -5))], eye, north, 0, Math.PI / 2), 'a relic widens it').not.toBe(null);
});

it('one aimed at comes before one that is nearer and to the side; a great one is aimed at anywhere from its feet to its head', () => {
  const near = weak(at('zombie', 1.6, -4)), aimed = weak(at('duskhound', 0, -5));
  expect(inThread([near, aimed], eye, north, 0)[0]).toBe(aimed);
  const great = weak(at('ashwhale', 0, -9)), up = { x: 0, y: 0.25, z: -Math.sqrt(1 - 0.0625) };
  expect(takenNow([great], eye, up, 0)).toBe(great);
});

it('one that lies beaten beside the player needs no aim', () => {
  const e = weak(at('duskhound', 4, -1));
  expect(takenNow([e], eye, north, 1000)).toBe(null);
  e.beatenUntil = 1000 + BEATEN_MS;
  expect(takenNow([e], eye, north, 1000)).toBe(e);
});
