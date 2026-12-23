// Where the eye goes when it steps back from the hero's head (src/fight/fightView.ts), and which way the screen then calls ahead.
import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Mob } from '../../src/ecs/entity.ts';
import { ecs } from '../../src/ecs/world.ts';
import { aheadOnScreen, fightLook, seeFight, skipFight, unseeFight, type Room } from '../../src/fight/fightView.ts';
import type { Kit } from '../../src/fight/heroKit.ts';
import { playerFight } from '../../src/fight/playerFight.ts';
import { KITS } from './kits.ts';

const EYE = 1.62, BALL = 0.25, DT = 1 / 60;
let camera: PerspectiveCamera, mobs: Mob[] = [], picture = { x: 0, y: 0, z: 0, yaw: 0 };
const husk = (x: number, z: number, y = 0) => { const e = ecs.add({ isMob: true, id: 700 + mobs.length, type: 'zombie', position: new Vector3(x, y + 0.55, z), rotation: 0, health: 100, maxHealth: 100 } as Mob) as Mob; mobs.push(e); return e; };
/** Rock as the ground's mesh is: a face that stops what comes to it, and nothing for what begins beyond it. */
const rock = ({ roof = 99, back = 99 } = {}): Room => ({
  sweep: (p, d, far) => {
    const hits = [d.y > 1e-6 && p.y <= roof - BALL ? (roof - BALL - p.y) / d.y : 99, d.z > 1e-6 && p.z <= back - BALL ? (back - BALL - p.z) / d.z : 99];
    const near = Math.min(...hits);
    return near < far ? near : null;
  },
  ahead: () => null,
});
/** The game's frame: the last picture off the camera, the fight's step on the hero's own feet, and the next one on. */
function see(seconds: number, { room = rock(), feet = true, on = true } = {}) {
  for (let t = 0; t < seconds; t += DT) {
    unseeFight();
    playerFight.afoot(feet);
    if (feet) playerFight.step(DT, { x: 0, y: 0, z: 0 }, camera.rotation.y + Math.PI, camera.rotation.x, 0, 0);
    seeFight(camera, on, DT, 1, room);
  }
  picture = { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: camera.rotation.y };
  unseeFight();
}
/** How far the way W walks lies off the way the picture looks. */
const astray = () => { const w = aheadOnScreen(camera.getWorldDirection(new Vector3())); return Math.abs(Math.atan2(-w.x, -w.z) - picture.yaw); };

beforeEach(() => {
  mobs = [];
  camera = new PerspectiveCamera(75, 16 / 9, 0.1, 500);
  camera.rotation.order = 'YXZ';
  camera.position.set(0, EYE, 0);
  playerFight.kit = { style: 'sword', moves: KITS.sword } as unknown as Kit;
});
afterEach(() => { for (const e of mobs) ecs.remove(e); playerFight.afoot(false); playerFight.kit = null; skipFight(camera); });

describe('ahead', () => {
  it('is ahead on the screen while the picture stands round a foe', () => {
    husk(0, -2.4);
    see(4);
    expect([fightLook.out, Math.abs(picture.yaw) > 0.3]).toEqual([1, true]);
    expect(astray()).toBeLessThan(0.03);
  });
  it('is where the hero looks once a wall behind has brought the eye in', () => {
    husk(0, -2.4);
    see(4, { room: rock({ back: 0.6 }) });
    expect(fightLook.out).toBe(0);
    expect(astray()).toBeLessThan(0.03);
  });
  it('is where the hero looks in a beast\'s body, taken on in the middle of a fight', () => {
    husk(0, -2.4);
    see(3);
    playerFight.press('light');
    see(0.3);
    see(2, { feet: false, on: false });
    expect([fightLook.out, fightLook.round]).toEqual([0, 0]);
    expect(astray()).toBeLessThan(0.03);
  });
});

it('a foe fought on the shore has no hold on the picture of a swimmer', () => {
  husk(0, -2.4);
  see(3);
  playerFight.press('light');
  see(0.3);
  see(3, { feet: false });
  expect(Math.abs(fightLook.round)).toBeLessThan(0.02);
});
