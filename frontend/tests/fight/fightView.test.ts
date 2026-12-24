// Where the eye goes when it steps back from the hero's head (src/fight/fightView.ts), and which way the screen then calls ahead.
import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Mob } from '../../src/ecs/entity.ts';
import { ecs } from '../../src/ecs/world.ts';
import { aheadOnScreen, fightLook, seeFight, skipFight, unseeFight, type Room } from '../../src/fight/fightView.ts';
import type { Kit } from '../../src/fight/heroKit.ts';
import { playerFight } from '../../src/fight/playerFight.ts';
import { eyeIs, gazeOf } from '../../src/render/playerEye.ts';
import { KITS } from './kits.ts';

const EYE = 1.62, BALL = 0.25, DT = 1 / 60;
let camera: PerspectiveCamera, mobs: Mob[] = [], picture = { x: 0, y: 0, z: 0, yaw: 0 };
const husk = (x: number, z: number, y = 0) => { const e = ecs.add({ isMob: true, id: 700 + mobs.length, type: 'zombie', position: new Vector3(x, y + 0.55, z), rotation: 0, health: 100, maxHealth: 100 } as Mob) as Mob; mobs.push(e); return e; };
/** Rock as the ground's mesh is: a face that stops what comes to it, and nothing for what begins beyond it. */
const rock = ({ roof = 99, floor = -99, back = 99, aside = 99, face = null as number | null } = {}): Room => ({
  sweep: (p, d, far) => {
    const to = (at: number, from: number, way: number) => (way > 1e-6 && from <= at - BALL + 1e-6 ? (at - BALL - from) / way : 99);
    const near = Math.min(to(roof, p.y, d.y), to(-floor, -p.y, -d.y), to(back, p.z, d.z), to(aside, p.x, d.x), to(aside, -p.x, -d.x));
    return near < far ? near : null;
  },
  veiled: () => false,
  ahead: () => null,
  face: () => face,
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
    playerFight.hand.press('light');
    see(0.3);
    see(2, { feet: false, on: false });
    expect([fightLook.out, fightLook.round]).toEqual([0, 0]);
    expect(astray()).toBeLessThan(0.03);
  });
});

it('a foe fought on the shore has no hold on the picture of a swimmer', () => {
  husk(0, -2.4);
  see(3);
  playerFight.hand.press('light');
  see(0.3);
  see(3, { feet: false });
  expect(Math.abs(fightLook.round)).toBeLessThan(0.02);
});

it('the view turns after one who falls, and not after one who fell long ago', () => {
  const foe = husk(0, -2.4), swung = (dyingUntil: number) => {
    foe.position.z = -2.4;
    see(3);
    const { yaw } = picture;
    playerFight.ours.falls = { ...foe, position: new Vector3(9, 0, 1), felled: { dir: foe.position, away: foe.position, at: foe.position, force: 4 }, dyingUntil };
    foe.position.z = -40; // a step out of reach
    let most = 0;
    for (let i = 0; i < 50; i++) { see(DT); most = Math.max(most, Math.abs(picture.yaw - yaw)); }
    playerFight.ours.falls = null;
    return most;
  };
  expect(swung(performance.now() + 60_000)).toBeGreaterThan(0.1);
  expect(swung(performance.now() - 60_000)).toBeLessThan(0.02);
});

it('who lay fallen a long while rises to a view that stands, however far it went round them', () => {
  see(0.5);
  playerFight.doing = 'fallen';
  see(30, { feet: false });
  expect(Math.abs(fightLook.round), 'SETUP: it goes round them').toBeGreaterThan(1);
  playerFight.doing = '';
  see(DT);
  let was = picture.yaw, turned = 0;
  for (let i = 0; i < 120; i++) { see(DT); turned += Math.abs(picture.yaw - was); was = picture.yaw; }
  expect(turned).toBeLessThan(0.1);
});

describe('under a roof', () => {
  // An upright phone's picture stands a metre over the head, and higher over one who stands behind.
  it.each([['alone', []], ['before a foe', [-2.4]], ['with one behind', [-2.4, 1.6]]] as [string, number[]][])('the picture is taken from below it, %s', (_who, foes) => {
    camera.aspect = 0.46;
    for (const z of foes) husk(0, z);
    for (const roof of [2, 2.3, 3]) {
      see(3, { room: rock({ roof }) });
      expect([roof, fightLook.out, picture.y < roof - BALL + 0.01]).toEqual([roof, 1, true]);
    }
    see(3);
    expect(picture.y).toBeGreaterThan(2.3);
  });
});

it('in a passage too narrow to stand beside a foe the picture stays in the hero\'s eyes, and does not go out and in', () => {
  husk(0, -2.4);
  const room = rock({ aside: 0.75 });
  see(2, { room });
  const outs = Array.from({ length: 90 }, () => { see(DT, { room }); return fightLook.out; });
  expect(Math.max(...outs)).toBe(0);
});

describe('in the water', () => {
  const swims = (seconds: number, face: number) => { playerFight.doing = 'swim'; see(seconds, { feet: false, room: rock({ face }) }); };
  afterEach(() => { playerFight.doing = ''; });
  it('a swimmer who looks up is seen from over the face', () => {
    for (const up of [0.2, 0.5, 0.9, 1.4]) {
      camera.rotation.x = up;
      swims(2, EYE - 0.8);
      expect([up, fightLook.out, picture.y > EYE - 0.8 + 0.25]).toEqual([up, 1, true]);
    }
  });
  it('and one on a ship\'s deck from over her planks, a higher deck behind them too', () => {
    for (const [planks, up] of [[0, 0.8], [0, 1.4], [1.5, 0], [1.5, 0.3], [1.5, 0.9]]) {
      camera.rotation.x = up;
      see(2, { room: rock({ face: planks }) });
      expect([planks, up, picture.y > planks + (planks ? 0.1 : 0.25)]).toEqual([planks, up, true]);
    }
  });
  it('a diver who looks down is seen from under it, once there is room there', () => {
    for (const down of [0.2, 0.5, 1.2]) {
      camera.rotation.x = -down;
      swims(2, EYE + 1.6);
      expect([down, fightLook.out, picture.y < EYE + 1.6 - 0.25]).toEqual([down, 1, true]);
    }
  });
  it('and one with their back to rock is not looked down on from the air', () => {
    playerFight.doing = 'swim';
    for (let i = 0; i < 90; i++) { see(DT, { feet: false, room: rock({ face: EYE + 0.9, back: 1.5 }) }); expect(picture.y).toBeLessThan(EYE + 0.9); }
  });
});

describe('on a hill', () => {
  /** How high on the screen a point stands, -1 the lower edge to 1 the upper. */
  const high = (x: number, y: number, z: number) => {
    unseeFight(); seeFight(camera, true, DT, 1, rock());
    camera.updateMatrixWorld();
    const at = new Vector3(x, y, z).project(camera).y;
    unseeFight();
    return at;
  };
  const brute = (z: number, y: number) => { husk(0, z, y); mobs[0].type = 'moss_brute'; mobs[0].position.y = y + 0.55; };
  it.each([['up it', 1.7], ['level', 0], ['down it', -1.7]])('a brute %s stands in the picture with the hero, whatever the player looks at', (_, y) => {
    for (const look of [-0.35, -0.1, 0.1]) {
      for (const e of mobs) ecs.remove(e);
      mobs = [];
      brute(-3.6, y);
      camera.rotation.set(look, 0, 0);
      see(4);
      const foe = playerFight.foes.focus()!, top = foe.shape[1].b[1] + foe.shape[1].r;
      expect(high(foe.x, foe.y + top, foe.z), `its head, looking ${look}`).toBeLessThan(1);
      expect(high(0, 0.7, 0), `the hero's belt, looking ${look}`).toBeGreaterThan(-1);
    }
  });
});

it('stays out of the grass when the hero looks up, and where the land rises behind them', () => {
  for (const [look, floor] of [[0.6, 0], [0, 1.15]]) {
    camera.rotation.x = look;
    see(3, { room: rock({ floor }) });
    expect(picture.y - floor, `looking ${look} up, the land at ${floor}`).toBeGreaterThan(0.8);
  }
  camera.rotation.x = 0.6;
  see(3, { room: rock({ floor: 0, roof: 1.9 }) });
  expect(picture.y, 'under a low roof').toBeLessThanOrEqual(1.9 - BALL + 1e-6);
});

it('what the hero looks at is asked of their own eye, in a frame and between two', () => {
  camera.aspect = 0.46; // upright, the picture nods down over the head
  husk(0, -2.4);
  see(2);
  eyeIs(camera);
  seeFight(camera, true, DT, 1, rock());
  camera.updateMatrixWorld(); // the picture is drawn
  const way = () => { const w = gazeOf(camera, new Vector3()); return [w.x, w.y, w.z].map((n) => Math.round(n * 1e6) / 1e6 + 0); };
  expect(way()).toEqual([0, 0, -1]);
  unseeFight();
  expect(way()).toEqual([0, 0, -1]);
});
