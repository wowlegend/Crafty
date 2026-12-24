// @vitest-environment jsdom
// The hero's own body as it is drawn (src/fight/FightHero.tsx), on the model and the moves that ship.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import * as THREE from 'three';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js')); // tests/gates/_r3f.jsx says why

const { modelsFromDisk } = await import('../render/_modelsFromDisk.js');
modelsFromDisk();
const { mountR3F } = await import('../gates/_r3f.jsx');
const { whenDrawn } = await import('../_support/whenLoaded.js');
const { default: FightHero } = await import('../../src/fight/FightHero.tsx');
const { fightLook } = await import('../../src/fight/fightView.ts');
const { setView } = await import('../../src/fight/viewPick.ts');
const { playerFight } = await import('../../src/fight/playerFight.ts');
const { GameMethods } = await import('../../src/GameMethods.ts');
const { tickWorldClock } = await import('../../src/game/worldClock.ts');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const fishing = await import('../../src/fishing/fishPose.ts');

const saved = useGameStore.getInitialState(), ship = GameMethods.ship;
let now, root, at, next, camera, scene;
async function step(seconds, each = null) {
  for (let i = 0; i < Math.round(seconds * 60); i++) { now += 1000 / 60; tickWorldClock(now); each?.(i); await root.step(1, 1 / 60); }
  scene.updateMatrixWorld(true);
}
const bone = (name) => scene.getObjectByName('fight-hero').getObjectByName(name).getWorldPosition(new THREE.Vector3());
/** How far the feet part and close while the hero goes on for a second: a stride is, and one who stands has none. */
async function stride(each) {
  let least = Infinity, most = 0;
  await step(1, (i) => { each?.(i); const d = bone('foot_L').distanceTo(bone('foot_R')); least = Math.min(least, d); most = Math.max(most, d); });
  return most - least;
}

beforeEach(async () => {
  now = 90000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  useGameStore.setState({ ...saved, isAlive: true, atTitle: false }, true);
  at = new THREE.Vector3(0, 0.95, 0); next = at;
  const body = { current: { translation: () => at, nextTranslation: () => next } };
  root = await mountR3F(<FightHero body={body} wallAt={() => null} />);
  ({ scene, camera } = root.three());
  fightLook.out = 1;
  await whenDrawn(() => playerFight.kit, () => step(0.1));
  playerFight.afoot(true);
}, 20000);
afterEach(async () => {
  await root.unmount();
  playerFight.afoot(false); playerFight.shell = null; fightLook.out = 0; GameMethods.ship = ship;
  vi.restoreAllMocks();
  useGameStore.setState(saved, true);
});

describe('on what moves under them', () => {
  it('a hero who stands still on a ship in full sail stands, and one who walks her deck walks', async () => {
    const hull = { x: 0, y: 0, z: 0, yaw: 0 }, turn = new THREE.Quaternion();
    GameMethods.ship = { aboard: () => true, hull: () => hull, turn, seenFromOutside: () => false };
    const sail = () => { hull.z -= 20 / 60; at.set(hull.x, at.y, hull.z); };
    await step(1, sail);
    expect(await stride(sail)).toBeLessThan(0.03);
    let far = 0;
    const walk = () => { sail(); far += 4 / 60; at.z -= far; };
    await step(0.5, walk);
    expect(await stride(walk)).toBeGreaterThan(0.3);
  });
});

it('on a screen faster than the world steps, the body stands where the picture is taken from, not a step behind', async () => {
  next = new THREE.Vector3(0, 0.95, -0.2); // the move this frame gave, which the next step will take
  await step(0.05);
  expect(scene.getObjectByName('fight-hero').position.z).toBeCloseTo(-0.2);
});

describe('whoever has the picture', () => {
  /** What of the hero is drawn: the whole body, the two arms before their own eyes, or nothing. */
  const drawn = () => { const g = scene.getObjectByName('fight-hero'), [whole, arms] = g.children.filter((o) => o.isSkinnedMesh); return !g.visible ? 'nothing' : whole.visible ? 'whole' : arms.visible ? 'arms' : 'nothing'; };
  beforeEach(() => { fightLook.out = 0; camera.position.set(0, 1.62, 0); });
  afterEach(() => { fightLook.staged = false; setView('behind'); });

  it('the roar\'s camera sees the hero whole until the beast comes, and no arms float before it', async () => {
    fightLook.staged = true;
    await step(0.05);
    expect(drawn(), 'on its way out of the head').toBe('nothing');
    camera.position.set(0, 4, 3);
    await step(0.05);
    expect(drawn()).toBe('whole');
    setView('eyes');
    camera.position.set(0, 1.62, 0.2);
    await step(0.05);
    expect(drawn()).toBe('arms');
  });
  it('and the ship\'s, as it comes in from astern off the wheel, no arms', async () => {
    let out = true;
    GameMethods.ship = { aboard: () => true, hull: () => ({ x: 0, y: 0, z: 0 }), turn: new THREE.Quaternion(), seenFromOutside: () => out };
    await step(0.05);
    expect(drawn()).toBe('nothing');
    out = false;
    await step(0.05);
    expect(drawn()).toBe('arms');
  });
});

describe('with a line out', () => {
  const { fishPose } = fishing, cast = (phase) => ({ phase, t: 1, dip: 0, tension: 0.5, sway: 0, dist: 10 });
  /** How far a fist is from the rod, which runs out of the front of the right one. */
  const off = () => {
    const [R, L] = ['fistR', 'fistL'].map((n) => scene.getObjectByName('fight-hero').getObjectByName(n)), at = R.getWorldPosition(new THREE.Vector3());
    const way = new THREE.Vector3(0, 0, 1).transformDirection(R.matrixWorld), to = L.getWorldPosition(new THREE.Vector3()).sub(at);
    return to.addScaledVector(way, -to.dot(way)).length();
  };
  afterEach(() => { Object.assign(fishPose, { cast: null, rod: 0, shows: false }); playerFight.doing = ''; });

  it.each(['wait', 'fight'])('both hands are on the rod while they %s, however calmly they stand', async (phase) => {
    Object.assign(fishPose, { cast: cast(phase), rod: 1, swing: phase === 'wait' ? 0.5 : 0.82, bend: 0.1 });
    await step(1.5);
    expect(off()).toBeLessThan(0.07);
  });

  it('the rod is not put on the back by who steps into the water with it', async () => {
    Object.assign(fishPose, { cast: cast('wait'), rod: 1, swing: 0.5, bend: 0 });
    playerFight.doing = 'swim';
    await step(1);
    const z = new THREE.Vector3(), g = scene.getObjectByName('fight-hero');
    expect(g.worldToLocal(g.getObjectByName('fistR').getWorldPosition(z)).z).toBeGreaterThan(0.1);
  });
});
