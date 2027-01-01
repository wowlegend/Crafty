// What colour the light in her sails has, which each pose writes anew: a ghost's is her own, and a ship on the air is no redder for more of it.
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { makeShip, type Ghost } from './shipModel.ts';

const LOOK = { set: 1, fill: 1, side: 0.3, rudder: 0, wheel: 0, gunYaw: 0, gunPitch: 0, recoil: 0, night: 1 };
/** Her sails' own light after a pose at `sky`, as the picture is handed it. */
function lightOf(sky: number, ghostly?: string) {
  const geometry = new Proxy({}, { get: () => ({ geometry: new THREE.BoxGeometry(), at: [0, 0, 0] }) }), stuff = () => new THREE.MeshStandardMaterial({ map: new THREE.Texture(), emissive: ghostly ?? '#000000' });
  const worn = { geometry, solid: stuff(), lit: stuff(), canvas: stuff() } as unknown as Parameters<typeof makeShip>[0];
  const ship = makeShip(worn, { ghost: ghostly ? { ...worn, sails: { more: () => true }, dispose() {} } as unknown as Ghost : null });
  ship.pose({ ...LOOK, sky }, 1);
  return ((ship.group.getObjectByName('ship-main') as THREE.Mesh).material as THREE.MeshStandardMaterial).emissive;
}

it('a ghost keeps the light she was given', () => {
  expect(lightOf(0, '#8dffdc').getHexString()).toBe('8dffdc');
});

it('however full of light her sails are, they are gold', () => {
  expect(lightOf(4).toArray()).toEqual(lightOf(1).toArray());
  expect(Math.min(...lightOf(4).toArray())).toBeGreaterThan(0);
});
