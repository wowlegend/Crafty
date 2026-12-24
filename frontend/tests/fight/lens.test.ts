// The lens behind the hero in the real village, among trunks and against rock (src/player/film.ts, src/fight/fightView.ts, src/player/probe.ts): it turns
// right round the hero without a jump, and never ends up in their head for a wall that opens before it. Before, a third of the pictures by the west houses
// were lost. It stays over the floor they stand on, which does not open; and behind a beast it does the same as behind the hero.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import RAPIER from '@dimforge/rapier3d-compat';
import type { RootState } from '@react-three/fiber';
import { Mesh, MeshBasicMaterial, PerspectiveCamera, Quaternion, Raycaster, Vector3 } from 'three';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EYE_HEIGHT_M } from '../../src/combat/swingOrigin.ts';
import { fightLook, skipFight, unseeFight } from '../../src/fight/fightView.ts';
import type { Kit } from '../../src/fight/heroKit.ts';
import { playerFight } from '../../src/fight/playerFight.ts';
import { BASE_CAPSULE, BEAST_FORMS, type CapsuleSize } from '../../src/game/beasts.ts';
import { CONTROLLER_OFFSET } from '../../src/game/kinematicMove.ts';
import { stepFilmed } from '../../src/player/film.ts';
import { makeSelf, type Frame } from '../../src/player/self.ts';
import { stepView } from '../../src/player/view.ts';
import { loadVillageModels, PAD_TOP } from '../../src/render/HubModels.tsx';
import { loadPlace } from '../../src/render/placeModels.ts';
import { modelReader } from '../../src/render/readModel.ts';
import { cutaway, FLOOR, MIDDLE, sightline } from '../../src/render/seeThrough.ts';
import { villageRoofs, villageSolids, type Models } from '../../src/render/villageGeometry.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { grownColliders } from '../../src/world/chop.ts';
import { WATCHTOWER } from '../../src/world/hubLayout.ts';
import { wallCollider } from '../../src/world/structureColliders.ts';
import { KITS } from './kits.ts';

const DT = 1 / 30, SPIN_S = 5;
let models: Models, world: RAPIER.World, camera: PerspectiveCamera;

beforeAll(async () => {
  await RAPIER.init();
  models = await loadVillageModels((url: string) => {
    const file = url.replace(/^\//, '');
    return loadPlace(file, () => {
      const b = readFileSync(resolve(process.cwd(), file)), own = new ArrayBuffer(b.length); // jsdom's own kind of buffer
      new Uint8Array(own).set(b);
      return modelReader().parseAsync(own, '');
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

const village = () => { const ground = () => PAD_TOP; for (const s of villageSolids(world, RAPIER, { tower: models.watchtower!.solid, roofs: villageRoofs(models, ground, PAD_TOP) }, ground, PAD_TOP)) s.make(); };
/** Somebody with their soles at (x, y, z), of that shape; `turn` films a frame of them. */
function stand(x: number, y: number, z: number, { halfHeight, radius }: CapsuleSize = BASE_CAPSULE) {
  const p = makeSelf(RAPIER, world, camera), at = { x, y: y + halfHeight + radius + CONTROLLER_OFFSET, z };
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, at.y, at.z));
  world.createCollider(RAPIER.ColliderDesc.capsule(halfHeight, radius), body);
  world.step();
  p.body.current = body;
  p.faced = true;
  const eye = { x, y: at.y + EYE_HEIGHT_M, z }, state = { camera, clock: { elapsedTime: 0 } } as unknown as RootState;
  const f = { body, at, dt: DT, state, vx: 0, vz: 0, feetY: y, trip: null, waterFace: null, grounded: true, swimming: false } as unknown as Frame;
  camera.position.set(eye.x, eye.y, eye.z);
  const turn = (by = 0) => {
    stepFilmed(p, f, state, DT, () => {
      camera.rotation.y += by;
      p.afoot = !p.formCam.active;
      playerFight.afoot(p.afoot);
      if (p.afoot) { playerFight.step(DT, { x, y, z }, camera.rotation.y + Math.PI, camera.rotation.x, 0, 0); camera.position.set(eye.x, eye.y, eye.z); } else stepView(p, f);
      return true;
    });
    return Math.hypot(camera.position.x - eye.x, camera.position.y - eye.y, camera.position.z - eye.z);
  };
  return { p, turn, leave: () => { unseeFight(); skipFight(camera); world.removeRigidBody(body); } };
}

/** The hero stands at (x, z) and looks round once. The least and the most the lens stood off, the most it moved to or fro in a second, how far it was out at least, and how far a wall opened. */
function lookRound(x: number, z: number, aspect = 16 / 9) {
  camera.aspect = aspect; camera.rotation.set(-0.05, 0, 0);
  const { turn, leave } = stand(x, PAD_TOP, z), out = { near: 99, far: 0, jump: 0, out: 1, cut: 0 };
  let was = NaN;
  for (let t = -1; t < SPIN_S; t += DT) {
    const d = turn(t > 0 ? (Math.PI * 2 * DT) / SPIN_S : 0);
    if (t > 0) { out.near = Math.min(out.near, d); out.far = Math.max(out.far, d); out.jump = Math.max(out.jump, Math.abs(d - was) / DT); out.out = Math.min(out.out, fightLook.out); out.cut = Math.max(out.cut, cutaway.value); }
    was = d;
  }
  leave();
  return out;
}

describe('the lens behind the hero', () => {
  it.each([['a computer', 16 / 9], ['a phone held upright', 9 / 19.5]] as const)('goes round them by every house without a jump, on %s', (_, aspect) => {
    village();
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

  it.each([['a computer', 16 / 9], ['a phone held upright', 9 / 19.5]] as const)('stays over the floor of the watchtower however high they look, on %s', (_, aspect) => {
    village();
    camera.aspect = aspect;
    const floor = WATCHTOWER.y + WATCHTOWER.floor, tower = new Mesh(models.watchtower!.near, new MeshBasicMaterial()), ray = new Raycaster(), chest = new Vector3(WATCHTOWER.x, floor + MIDDLE, WATCHTOWER.z);
    tower.position.set(WATCHTOWER.x, WATCHTOWER.y, WATCHTOWER.z);
    tower.updateMatrixWorld();
    for (const up of [0.6, 0.9, 1.2]) for (const round of [0, 1.6, 3.1, 4.7]) {
      camera.rotation.set(up, round, 0);
      const { turn, leave } = stand(chest.x, floor, chest.z);
      for (let t = 0; t < 1.5; t += DT) turn();
      const { position: lens } = camera, way = chest.clone().sub(lens);
      ray.set(lens, way.clone().normalize());
      ray.far = way.length() - 0.3;
      // What of the tower stays whole before them (render/seeThroughNode.ts `stands`) and hides them.
      const kept = ray.intersectObject(tower).filter((hit) => hit.point.y < chest.y + FLOOR).length;
      expect([up, round, fightLook.out, kept], `the lens ${(lens.y - floor).toFixed(2)} m over it`).toEqual([up, round, 1, 0]);
      leave();
    }
  });
});

describe('the lens behind a beast', () => {
  const as = (held: boolean) => useGameStore.setState({ beastFormActive: held });
  afterEach(() => as(false));
  /** A golem at the middle, seen for a second: how far off the lens is, and how far what is before it opens. */
  function golem() {
    as(true);
    camera.rotation.set(-0.1, 0, 0);
    const { p, turn, leave } = stand(0, PAD_TOP, 0, BEAST_FORMS.arcane);
    p.formCam = { active: true, t: 1, fwd: [0, 0, -1], phase: 'held', back: 0 };
    let off = 0;
    for (let t = 0; t < 1; t += DT) off = turn();
    const seen = { off, opens: sightline.value.w, cut: cutaway.value };
    leave();
    return seen;
  }
  it('goes through a wall of the village, which opens, and rock stops it', () => {
    const wall = wallCollider(world, RAPIER, { p: new Vector3(0, PAD_TOP + 2, 2.5), q: new Quaternion(), half: [3, 3, 0.2] });
    const through = golem();
    expect([through.off > 5, through.opens, through.cut > 0.9], JSON.stringify(through)).toEqual([true, 1, true]);
    world.removeCollider(wall, false);
    box(0, PAD_TOP + 2, 2.5, 3, 3, 0.2);
    const rock = golem();
    expect(rock.off, JSON.stringify(rock)).toBeLessThan(2.5);
  });
});
