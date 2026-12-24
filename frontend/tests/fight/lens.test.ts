// The lens behind the hero in the real village, among trunks and against rock (src/fight/fightView.ts, src/player/probe.ts): it turns right round
// the hero without a jump, and never ends up in their head for a wall that opens before it. Before, a third of the pictures by the west houses were lost.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import RAPIER from '@dimforge/rapier3d-compat';
import { PerspectiveCamera } from 'three';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fightLook, seeFight, skipFight, unseeFight, type Room } from '../../src/fight/fightView.ts';
import type { Kit } from '../../src/fight/heroKit.ts';
import { playerFight } from '../../src/fight/playerFight.ts';
import { lensStops, sweepCamera, veiled } from '../../src/player/probe.ts';
import type { Self } from '../../src/player/self.ts';
import { loadVillageModels, PAD_TOP } from '../../src/render/HubModels.tsx';
import { loadPlace, placeLoader } from '../../src/render/placeModels.ts';
import { cutaway } from '../../src/render/seeThrough.ts';
import { villageRoofs, villageSolids, type Models } from '../../src/render/villageGeometry.ts';
import { grownColliders } from '../../src/world/chop.ts';
import { KITS } from './kits.ts';

// Walls open for the lens on WebGPU alone, which is what most players draw with.
vi.mock('../../src/render/rendererBackend.ts', async (real) => ({ ...await real<object>(), WEBGPU: true }));

const EYE = 1.62, DT = 1 / 30, SPIN_S = 5;
let models: Models, world: RAPIER.World, camera: PerspectiveCamera;

beforeAll(async () => {
  await RAPIER.init();
  models = await loadVillageModels((url: string) => {
    const file = url.replace(/^\//, '');
    return loadPlace(file, () => {
      const b = readFileSync(resolve(process.cwd(), file)), own = new ArrayBuffer(b.length); // jsdom's own kind of buffer
      new Uint8Array(own).set(b);
      return placeLoader().parseAsync(own, '');
    });
  });
}, 60000);

const box = (x: number, y: number, z: number, hx: number, hy: number, hz: number) => world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z));
beforeEach(() => {
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  box(0, PAD_TOP - 1, 0, 60, 1, 60);
  camera = new PerspectiveCamera(75, 16 / 9, 0.1, 500);
  camera.rotation.order = 'YXZ';
  playerFight.kit = { style: 'sword', moves: KITS.sword } as unknown as Kit;
});
afterEach(() => { playerFight.afoot(false); playerFight.kit = null; skipFight(camera); grownColliders.clear(); world.free(); });

/** The hero stands at (x, z) and looks round once. The least and the most the lens stood off, the most it moved to or fro in a second, how far it was out at least, and how far a wall opened. */
function lookRound(x: number, z: number, aspect = 16 / 9) {
  camera.aspect = aspect;
  const self = { world, rapier: RAPIER, body: { current: null }, others: () => true } as unknown as Self;
  const room: Room = { sweep: (a, d, far) => sweepCamera(self, a, d, far, lensStops), veiled: (a, d, far) => veiled(self, a, d, far, 0.2), ahead: () => null, face: () => null };
  const eye = { x, y: PAD_TOP + EYE, z }, out = { near: 99, far: 0, jump: 0, out: 1, cut: 0 };
  camera.position.set(eye.x, eye.y, eye.z); camera.rotation.set(-0.05, 0, 0);
  let was = NaN;
  for (let t = -1; t < SPIN_S; t += DT) {
    unseeFight();
    if (t > 0) camera.rotation.y += (Math.PI * 2 * DT) / SPIN_S;
    playerFight.afoot(true);
    playerFight.step(DT, { x: eye.x, y: PAD_TOP, z: eye.z }, camera.rotation.y + Math.PI, camera.rotation.x, 0, 0);
    seeFight(camera, true, DT, 1, room);
    const d = Math.hypot(camera.position.x - eye.x, camera.position.y - eye.y, camera.position.z - eye.z);
    if (t > 0) { out.near = Math.min(out.near, d); out.far = Math.max(out.far, d); out.jump = Math.max(out.jump, Math.abs(d - was) / DT); out.out = Math.min(out.out, fightLook.out); out.cut = Math.max(out.cut, cutaway.value); }
    was = d;
  }
  unseeFight();
  return out;
}

describe('the lens behind the hero', () => {
  it.each([['a computer', 16 / 9], ['a phone held upright', 9 / 19.5]] as const)('goes round them by every house without a jump, on %s', (_, aspect) => {
    const ground = () => PAD_TOP;
    for (const s of villageSolids(world, RAPIER, { tower: models.watchtower!.solid, roofs: villageRoofs(models, ground, PAD_TOP) }, ground, PAD_TOP)) s.make();
    world.step();
    for (const [x, z] of [[-8.5, 6], [-9.3, 2.5], [-13, 2], [-9, 14.2], [-11, -5], [-9, -8], [11, -8], [11, -4.5], [9.2, 1.2], [15.2, 2.2], [8, 9.5], [12, 1]]) {
      const seen = lookRound(x, z, aspect);
      expect([x, z, seen.out, seen.near > 2.2, seen.jump < 6], JSON.stringify(seen)).toEqual([x, z, 1, true, true]);
    }
  });

  it('goes through a trunk beside them, which opens; rock stops it', () => {
    const trunk = box(0, PAD_TOP + 3, 1.1, 0.5, 3, 0.5);
    grownColliders.add(trunk.handle);
    world.step();
    const wood = lookRound(0, 0);
    expect([wood.out, wood.near > 2.2, wood.jump < 6, wood.cut > 0.9], JSON.stringify(wood)).toEqual([1, true, true, true]);
    grownColliders.clear();
    const rock = lookRound(0, 0);
    expect(rock.near, JSON.stringify(rock)).toBeLessThan(1.5);
  });
});
