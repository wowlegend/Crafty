// @vitest-environment jsdom
// The hero's own body as it is drawn (src/fight/FightHero.tsx), on the model and the moves that ship.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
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
const { thud } = await import('../../src/fight/thuds.ts');
const { begin } = await import('../../src/fight/fighter.ts');
const { Dust } = await import('../../src/fight/dust.ts');
const { GameMethods } = await import('../../src/GameMethods.ts');
const { ecs } = await import('../../src/ecs/world.ts');
const { emitMobKill } = await import('../../src/game/mobKillBus.ts');
const { THIMBLE, form } = await import('../../src/powers/form.ts');
const { tickWorldClock } = await import('../../src/game/worldClock.ts');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const fishing = await import('../../src/fishing/fishPose.ts');
const { GREATS } = await import('../../src/motion/casts.ts');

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

it('a great blow breaks the ground it falls on into earth, and not a deck or a roof over it', async () => {
  const broken = () => scene.getObjectByName('fight-effects').children.filter((m) => m.geometry.type === 'PlaneGeometry' && m.visible && m.geometry.drawRange.count > 0).map((m) => m.position.y);
  useGameStore.setState({ getMobFloor: () => -6 }); // the bed of the sea
  thud({ at: { x: 0, y: 2.4, z: 0 }, weight: 2, rolls: 3 });
  await step(0.1);
  expect(broken()).toEqual([]);
  useGameStore.setState({ getMobFloor: () => 2.2 });
  thud({ at: { x: 0, y: 2.4, z: 0 }, weight: 2, rolls: 3 });
  await step(0.1);
  expect(broken()).toEqual([2.2]);
});

describe('what a blow that was held for does to the land it goes over', () => {
  /** How far over the ground (Infinity: over none) each corner of the earth it tore lies, and each billow it threw more than two metres ahead. */
  async function over(weapon, style, floor, soles = 0) {
    useGameStore.setState({ getMobFloor: floor, isSpawnChunkLoaded: true, worldDrawn: true, equipment: { ...saved.equipment, weapon } });
    at.set(0, soles + 0.95, 0);
    await whenDrawn(() => playerFight.kit?.style === style, () => step(0.1));
    await step(10); // what an earlier blow tore has closed
    const billows = vi.spyOn(Dust.prototype, 'throw').mockClear(), { me, kit } = playerFight, height = (x, y, z) => { const g = floor(x, z, y); return g === null ? Infinity : y - g; };
    Object.assign(me, { x: 0, y: soles, z: 0, yaw: 0 });
    begin(me, kit.moves.charged3, null);
    await step(0.8, () => { me.ms += 1000 / 60; });
    me.move = null;
    const torn = scene.getObjectByName('fight-effects').children.filter((m) => m.geometry.type === 'PlaneGeometry' && m.visible && m.geometry.drawRange.count > 0).flatMap((m) => {
      const p = m.geometry.attributes.position;
      return Array.from({ length: p.count }, (_, i) => height(m.position.x + p.getX(i), m.position.y + p.getY(i), m.position.z + p.getZ(i)));
    });
    return { torn, dust: billows.mock.calls.map(([b]) => b).filter((b) => b.z > 2).map((b) => height(b.x, b.y, b.z)) };
  }
  const hill = (_x, z) => -z / 4, deck = () => -6, cliff = (_x, z) => (z < 5 ? 0 : -20);

  it('an axe\'s tear lies on the hillside it goes down, with its dust, and ends where the land does', async () => {
    for (const land of [hill, cliff]) {
      const { torn, dust } = await over('Wood Axe', 'axe', land);
      expect(torn.length, land.name).toBeGreaterThan(0);
      expect(dust.length, land.name).toBeGreaterThan(0);
      expect(Math.max(...dust), `${land.name}: the highest billow over the ground`).toBeLessThan(0.3);
      if (land === hill) expect(Math.max(...torn), 'the highest corner over the ground').toBeLessThan(0.3);
    }
    expect(await over('Wood Axe', 'axe', deck, 2.4), 'on a deck').toEqual({ torn: [], dust: [] });
  });
  it('a sword\'s cut that flies on throws up the ground under it, and nothing past a ship\'s rail', async () => {
    const { dust } = await over('Wood Sword', 'sword', hill);
    expect(dust.length).toBeGreaterThan(0);
    expect(Math.max(...dust)).toBeLessThan(0.3);
    expect((await over('Wood Sword', 'sword', deck, 2.4)).dust).toEqual([]);
  });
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
  it('somebody as small as a thimble sees the hands that hold the weapon where anybody does', async () => {
    setView('eyes');
    const down = async (tall) => {
      form.tall = tall;
      camera.position.set(0, 1.62 * tall, 0);
      await step(0.3);
      const { x, y, z } = bone('fistR').sub(camera.position);
      return Math.atan2(-y, Math.hypot(x, z));
    };
    try { expect(await down(THIMBLE)).toBeCloseTo(await down(1), 1); } finally { form.tall = 1; }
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

describe('a great spell that is held for', () => {
  let el;
  beforeEach(() => { GameMethods.powers = { gathers: () => el, body: () => null }; });
  afterEach(() => { delete GameMethods.powers; playerFight.me.yaw = 0; playerFight.deed = null; });

  it('through the hero\'s own eyes both hands stay in the picture for as long as it lasts, and one at least all the while it is thrown', async () => {
    fightLook.out = 0; playerFight.me.yaw = Math.PI;
    const eyes = new THREE.PerspectiveCamera(72, 1.6);
    camera.position.set(0, 1.62, 0); eyes.position.copy(camera.position); eyes.updateMatrixWorld();
    const off = () => ['fistL', 'fistR'].map((n) => { const p = bone(n).project(eyes); return Math.max(Math.abs(p.x), Math.abs(p.y)); });
    for (const it of ['fire', 'frost', 'storm', 'void']) {
      el = it;
      await step(1);
      expect(Math.max(...off()), `${it} held`).toBeLessThan(1);
      el = null; playerFight.act(GREATS[it]);
      let far = 0;
      await step(0.5, () => { far = Math.max(far, Math.min(...off())); });
      expect(far, `${it} let go`).toBeLessThan(1);
    }
  });

  it('goes on with another weapon in the hand, and is over in the body that comes back from a beast\'s', async () => {
    const wide = () => bone('fistL').distanceTo(bone('fistR'));
    el = 'void';
    await step(1);
    expect(wide()).toBeGreaterThan(1.2);
    useGameStore.setState({ equipment: { ...saved.equipment, weapon: 'Wood Axe' } });
    await whenDrawn(() => playerFight.kit?.style === 'axe', () => step(0.1));
    await step(0.6);
    expect(wide()).toBeGreaterThan(1.2);
    useGameStore.setState({ beastFormActive: true });
    await step(0.3);
    el = null;
    useGameStore.setState({ beastFormActive: false });
    await step(0.6);
    expect(wide()).toBeLessThan(1);
  });

  it('from behind the hero turns with the look, and does not go on facing the way they ran', async () => {
    el = null;
    await step(0.6, () => { at.x += 5 / 60; });
    await step(0.6);
    const ahead = () => new THREE.Vector3(0, 0, 1).transformDirection(scene.getObjectByName('fight-hero').matrixWorld);
    expect(ahead().x, 'SETUP: they face where they ran').toBeGreaterThan(0.8);
    el = 'fire';
    await step(1);
    expect(ahead().z, 'the look goes down -z').toBeLessThan(-0.9);
  });
});

it('a monster that a friend\'s browser runs goes down as the player\'s blow threw it once that one says it fell, and not before', () => {
  const husk = (x) => ecs.add({ isMob: true, id: 70 + x, type: 'zombie', remote: true, position: new THREE.Vector3(x, 0.55, 1.5), rotation: 0, health: 1, maxHealth: 100 });
  const [struck, stood] = [husk(0), husk(4)];
  playerFight.ours.felt(struck, { x: 0, z: 0 });
  const before = struck.felled;
  struck.position.x += 0.5; // it was moved on a little meanwhile
  for (const e of [struck, stood]) emitMobKill(e.type, e.position.toArray(), 'player', e);
  ecs.remove(struck); ecs.remove(stood);
  expect([before, stood.felled]).toEqual([undefined, undefined]); // the other fell of something else
  expect(struck.felled.dir.z).toBeGreaterThan(0.5);
  expect(struck.felled.at.x).toBeCloseTo(0.5);
});

it('the poses a slipped blow leaves go out, whatever body the player puts on meanwhile', async () => {
  const lit = () => scene.getObjectByName('fight-ghosts').children.filter((m) => m.visible && m.material.color.r + m.material.color.g + m.material.color.b > 0.02).length;
  const e = ecs.add({ isMob: true, id: 870, type: 'zombie', position: new THREE.Vector3(0, 0.55, 1.4), rotation: Math.PI, health: 100, maxHealth: 100 });
  try {
    playerFight.step(1 / 60, { x: 0, y: 0, z: 0 }, 0, 0, 0, 0);
    playerFight.theirs.slipped(e);
    await step(0.3, () => { at.x += 0.12; }); // the roll
    expect(lit(), 'SETUP: it leaves some').toBeGreaterThan(0);
    form.dragon = 1; // the Heart is woken, and the dragon has the picture
    await step(1);
    expect(lit()).toBe(0);
  } finally { form.dragon = 0; ecs.remove(e); }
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

it('the block they build with is in the hand in place of the weapon, till a blow, the water or a giant\'s body needs it', async () => {
  useGameStore.setState({ equipment: { ...saved.equipment, weapon: 'Iron Sword' } });
  const seen = (name) => { let o = scene.getObjectByName(name); if (!o) return false; for (; o; o = o.parent) if (!o.visible) return false; return true; };
  const hand = () => [seen('held-block'), seen('held-outside')];
  await whenDrawn(() => seen('held-outside'), () => step(0.1));
  expect(scene.getObjectByName('held-block')).toBeUndefined();
  await act(() => useGameStore.getState().setSelectedBlock('snow'));
  await step(1);
  expect(hand()).toEqual([true, false]);
  expect(scene.getObjectByName('held-block').getWorldPosition(new THREE.Vector3()).y, 'out of the grass').toBeGreaterThan(1);
  playerFight.doing = 'swim'; await step(0.1);
  expect(hand(), 'swimming').toEqual([false, true]);
  playerFight.doing = ''; form.tall = 3; await step(0.1);
  expect(hand(), 'a giant').toEqual([false, true]);
  form.tall = 1; playerFight.hand.press('light'); await step(0.1);
  expect(hand(), 'a blow').toEqual([false, true]);
  playerFight.me.move = null; playerFight.clock += 2; await step(0.1);
  expect(hand(), 'and back').toEqual([true, false]);
  playerFight.me.guard.up = true; await step(0.1);
  expect(hand(), 'a guard, however long it is held').toEqual([false, true]);
  playerFight.me.guard.up = false; await step(0.1);
  await act(() => useGameStore.setState({ building: 0 })); await step(0.1);
  expect(hand(), 'put back on the belt').toEqual([false, true]);
});
