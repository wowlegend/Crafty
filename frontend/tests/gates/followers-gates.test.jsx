// @vitest-environment jsdom
// Whoever follows the player, on ground the game's own index reads: the squad's real bridge (world/SquadAISystem.jsx) and
// the pup's brain (pets/petBrain.ts), stepped frame by frame.
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { G, builtLand } from '../_support/builtLand.js';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('./_r3f.jsx');
const { SquadAISystem } = await import('../../src/world/SquadAISystem.jsx');
const { useGameStore } = await import('../../src/store/useGameStore');
const { GameMethods } = await import('../../src/GameMethods');
const { mobEntity } = await import('../../src/game/mobTypes.js');
const { tickWorldClock, worldNow } = await import('../../src/game/worldClock.js');
const { combatPose } = await import('../../src/render/characterInstance.js');
const { pet, stepPet, resetPet } = await import('../../src/pets/petBrain.ts');
const { ecs, mobsQuery, alliesQuery } = await import('../../src/ecs/world');
const { dozes } = await import('../../src/game/wildLife.ts');
const { reached } = await import('../../src/game/spare.ts');
const { registerCreatureTypes } = await import('../../src/game/creatures.ts');
const { makeCreatureSkillRunner } = await import('../../src/creatures/creatureSkillRunner.ts');

const was = useGameStore.getState();
let scene = null, wall = 5_000_000, blows = [], id = 0;
afterEach(async () => {
  await scene?.unmount();
  scene = null;
  for (const e of [...mobsQuery.entities, ...alliesQuery.entities]) ecs.remove(e);
  resetPet();
  delete GameMethods.damageMob;
  useGameStore.setState({ getMobFloor: was.getMobFloor, getMobGroundLevel: was.getMobGroundLevel, gameCamera: was.gameCamera, pup: null });
});
/** Its feet `up` over G. */
const body = (more, type, x, up, z) => { const e = Object.assign(mobEntity(type, `f${++id}`, new THREE.Vector3(x, G + up + 0.5, z)), more); if (more.isAlly) delete e.isMob; return ecs.add(e); };
const ally = (x, up, z) => body({ isAlly: true, lastAllyAttack: -99 }, 'zombie', x, up, z);
const foe = (x, up, z) => body({ health: 1000, maxHealth: 1000 }, 'zombie', x, up, z);

/** `seconds` with the player's feet at `at(t)`, [x, up, z]; the pup beside the squad when there is one. */
async function play(ground, at, seconds, { hz = 60 } = {}) {
  const camera = { position: new THREE.Vector3() };
  GameMethods.damageMob = (mobId, n) => { blows.push([mobId, n]); return null; };
  blows = [];
  useGameStore.setState({ getMobFloor: ground.floorAt, getMobGroundLevel: ground.topAt, gameCamera: camera, isAlive: true });
  scene ??= await mountR3F(<SquadAISystem />);
  for (let i = 0; i < seconds * hz; i++) {
    const [x, up, z] = at(i / hz);
    camera.position.set(x, G + up + 1.62, z);
    wall += 1000 / hz;
    tickWorldClock(wall);
    await scene.step(1, 1 / hz);
    stepPet(1 / hz);
  }
}
const still = (...p) => () => p;

// A hall 12 m under the grass, nine metres each way and four high, with a shaft down into it.
const HILL = 12;
const cellar = () => builtLand([], () => HILL, (x, y, z) => (Math.abs(x) <= 4 && Math.abs(z) <= 4 && y >= 0 && y < 4) || (x === 0 && z === 0 && y >= 0));

describe('a player who goes underground', () => {
  it('has the squad beside them there, and neither they nor the pup hit through the rock from up on the grass', async () => {
    const ground = cellar();
    const mates = [ally(3, HILL, 1), ally(-3, HILL, 1)];
    const below = foe(3.4, 0, 1);
    below.passive = true; // it only stands there, till they have come
    useGameStore.setState({ pup: { name: 'Rex', stage: 2, wins: 0 } });
    await play(ground, still(0.5, HILL, 2.5), 1);
    expect(pet.y, 'SETUP: the pup is not on the grass').toBeCloseTo(G + HILL, 1);
    below.passive = false;
    await play(ground, still(0.5, 0, 0.5), 0.8);
    expect(mates.map((a) => a.position.y), 'before the player has settled down there').toEqual([G + HILL + 0.5, G + HILL + 0.5]);
    expect(blows, 'from up on the grass').toEqual([]);
    await play(ground, still(0.5, 0, 0.5), 3);
    for (const a of mates) expect(a.position.y).toBeCloseTo(G + 0.5, 3);
    expect(blows.length, 'and they fight there').toBeGreaterThan(1);
  });
  it('and one with no room beside them is left alone', async () => {
    const ground = builtLand([], () => HILL, (x, y, z) => x === 0 && z === 0 && y >= 0); // a bare shaft
    const a = ally(3, HILL, 1);
    await play(ground, still(0.5, 0, 0.5), 3);
    expect(a.position.y).toBe(G + HILL + 0.5);
  });
  it('one who glides over them does not have them jump about', async () => {
    const a = ally(3, 0, 1);
    await play(builtLand([[0, 7, 0]]), (t) => [0.5, 14 - t * 2, 0.5], 3);
    expect(a.position.y).toBe(G + 0.5);
  });
});

describe('the squad', () => {
  it('fights on down a hillside', async () => {
    const slope = builtLand([], (x) => Math.max(-4, Math.min(16, Math.round(x / 2) + 8)));
    const a = ally(-9, 4, 0.5);
    foe(6, 11, 0.5);
    await play(slope, still(-10.5, 3, 0.5), 5);
    expect(blows.length).toBeGreaterThan(0);
    expect(a.position.x).toBeGreaterThan(3);
  });
  it('turns to where it walks, and to what it strikes', async () => {
    const a = ally(-9, 0, 0.5);
    expect(a.rotation).toBe(0);
    await play(builtLand(), still(6.5, 0, 0.5), 1);
    expect(a.rotation, 'it walks east').toBeCloseTo(Math.PI / 2, 2);
    const e = foe(a.position.x - 1.5, 0, 0.5);
    await play(builtLand(), still(6.5, 0, 0.5), 0.2);
    expect(blows).toEqual([[e.id, expect.any(Number)]]);
    expect(a.rotation, 'its foe is behind it').toBeCloseTo(-Math.PI / 2, 2);
    expect(combatPose(a, 0, worldNow(), 400, {})?.clip, 'its body strikes').toBe('strike');
  });
  it('goes as fast on a slow machine as on a quick one', async () => {
    const gone = [];
    for (const hz of [5, 30, 60, 120]) {
      const a = ally(-20, 0, 0.5);
      await play(builtLand(), still(15.5, 0, 0.5), 2, { hz });
      gone.push(a.position.x + 20);
      ecs.remove(a);
    }
    for (const m of gone) expect(m, gone.map((g) => g.toFixed(2)).join(', ')).toBeCloseTo(gone[0], 0);
    expect(gone[0]).toBeGreaterThan(7);
  });
});

describe('what they leave to their player', () => {
  /** One of each: a plain one, one whose skill reaches fourteen metres, and the pup. */
  const all = () => {
    registerCreatureTypes();
    ally(2, 0, 2); body({ isAlly: true, lastAllyAttack: -99 }, 'dynamollusk', -2, 0, 2);
    useGameStore.setState({ isDay: true, binds: 2, pup: { name: 'Rex', stage: 2, wins: 0 }, playerPosition: { x: 0.5, y: G + 1.62, z: 0.5 }, creatureSkillStep: makeCreatureSkillRunner(useGameStore) });
  };
  const strikes = async (seconds = 3) => { await play(builtLand(), still(0.5, 0, 0.5), seconds); return new Set(blows.map(([, n]) => n)).size; };
  afterEach(() => { reached.at = -Infinity; useGameStore.setState({ creatureSkillStep: null, binds: 0 }); });

  it('is whoever lies asleep, until it is up', async () => {
    all();
    const e = foe(10.5, 0, 0.5);
    for (e.natural = true, e.id = 1; ![0, 1, 2, 3, 4].every((s) => dozes(e, wall / 1000 + s, wall, false)); e.id++);
    expect(await strikes()).toBe(0);
    e.isAggro = true;
    expect(await strikes(), 'the plain one, the skill and the pup').toBe(3);
  });
  it('is whoever they have just reached for', async () => {
    all();
    const e = foe(8.5, 0, 0.5);
    Object.assign(reached, { id: e.id, at: wall });
    expect(await strikes()).toBe(0);
    reached.id = null;
    expect(await strikes()).toBe(3);
  });
});
