import { afterEach, expect, it } from 'vitest';
import { Group, Mesh, Scene } from 'three';
import { leaveCountryOut } from './country.ts';

const scene = new Scene(), named = (name: string, ...kids: (Mesh | Group)[]) => { const g = new Group(); g.name = name; if (kids.length) g.add(...kids); return g; };
const leaf = new Mesh(), mob = new Mesh(), oak = named('forest', leaf), room = named('mission-bell', named('water')), cast = named('mob', mob);
oak.layers.mask = 5;
scene.add(named('', oak, cast), room);
afterEach(() => leaveCountryOut(scene, false));

it('leaves the woods out of the picture and nobody who stands in the room, and puts all back as it was', () => {
  leaveCountryOut(scene, true, room);
  expect([oak.layers.mask, leaf.layers.mask, mob.layers.mask, room.children[0].layers.mask]).toEqual([0, 0, 1, 1]);
  const late = named('landmark-owl');
  scene.add(late);
  for (let i = 0; i < 100; i++) leaveCountryOut(scene, true, room);
  expect(late.layers.mask).toBe(0);
  leaveCountryOut(scene, false);
  expect([oak.layers.mask, leaf.layers.mask, late.layers.mask]).toEqual([5, 1, 1]);
});
