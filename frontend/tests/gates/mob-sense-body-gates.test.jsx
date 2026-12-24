// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeAll, afterAll } from 'vitest';
import * as THREE from 'three';
import { render, cleanup, act } from '@testing-library/react';

/**
 * MOBS SENSE THE BODY, NOT THE CAMERA (game/mobSenses.js mobSensePoint, systems/playerSensePoint.js).
 *
 * The camera carries the walk bob, the shake, the verb kicks and, for the roar, a reveal pose 4.5 m behind and 2.2 m up.
 * When the AI posted the camera as the player's position, a zombie beside the player could not swing during the roar
 * and one beside the reveal camera could. Each case stages the reveal (the camera at transformCamPose's hold) and the
 * body as the Player's loop samples it every live frame (game/combatStance.js stanceFrame), then drives a real reader
 * through R3F (tests/gates/_r3f.jsx):
 *   - the AI tick (systems/AIWorkerSystem.jsx, its Web Worker stubbed): the playerPos it posts, run through the real
 *     worker (workers/ai.worker.ts, its `self` shimmed): a zombie beside the body lands a blow, a moss brute beside the
 *     reveal camera does not;
 *   - the worker's reply: an archer's arrow is aimed at the body's eye, and a spider's leap runs toward the body;
 *   - an arrow in flight (systems/EnemyProjectileSystem.tsx): one flying at the body's eye lands, one flying through the
 *     reveal camera does not;
 *   - the player's blow (systems/CombatSystem.jsx damageMob, mounted with react-dom): the mob is knocked away from the
 *     body.
 * From the camera each verdict flips, so every case tells the two points apart.
 * BLIND SPOT: the Player's own loop is not mounted; the body sample is staged by calling stanceFrame as the loop does.
 */
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('../../src/audio/SoundManager', () => ({ useGameSounds: () => ({ playHit: () => {} }) }));
const worker = vi.hoisted(() => ({ posts: [], live: null }));
vi.mock('../../src/workers/ai.worker.ts?worker', () => ({
  default: class FakeAIWorker {
    constructor() { worker.live = this; }
    postMessage(m) { worker.posts.push(m); }
    terminate() {}
  },
}));
const { mountR3F } = await import('./_r3f.jsx');
const { AIWorkerSystem } = await import('../../src/systems/AIWorkerSystem.jsx');
const { EnemyProjectileSystem } = await import('../../src/systems/EnemyProjectileSystem.tsx');
const { useGameStore } = await import('../../src/store/useGameStore');
const { transformCamPose } = await import('../../src/game/transformCam.js');
const { stanceFrame } = await import('../../src/game/combatStance.js');
const { stance } = await import('../../src/game/stanceState.js');
const { EYE_HEIGHT_M } = await import('../../src/combat/swingOrigin.js');
const { ecs } = await import('../../src/ecs/world.js');
const { mobEntity } = await import('../../src/game/mobTypes.ts');
const { CombatSystem } = await import('../../src/systems/CombatSystem.jsx');
const { GameMethods } = await import('../../src/GameMethods');

// The real worker, run in this process: it assigns self.onmessage and replies through self.postMessage.
const replies = [];
let onmessage;
beforeAll(async () => {
  vi.stubGlobal('self', { postMessage: (m) => replies.push(m), set onmessage(fn) { onmessage = fn; }, get onmessage() { return onmessage; } });
  await import('../../src/workers/ai.worker.ts');
});
// The worker replies through `self` when it runs, not when it loads, so the shim stays for the file.
afterAll(() => { vi.unstubAllGlobals(); });

const NOW = 10_000_000;
const mobAt = (type, x, y, z) => ({
  id: type, passive: false, x, y, z, targetX: x, targetZ: z, isMoving: false, isAggro: true, lastAttackTime: 0,
  windupUntil: 0, damage: 5, type, moveTimer: 0, speed: 0, rotation: 0, health: 100, maxHealth: 100, heightGrid: null,
});
/** Two seconds of real worker ticks: does the monster land a blow on `playerPos`? */
function lands(playerPos, mob) {
  let m = { ...mob, slow: 1, way: null, open: true, readyAt: 0, againAt: 0, act: '', actPhase: '' };
  for (let t = 0; t < 2000; t += 66) {
    onmessage({ data: { type: 'TICK', playerPos, now: NOW + t, delta: 0.066, mobs: [m] } });
    const { attacks, updates } = replies[replies.length - 1];
    if (attacks.some((a) => a.type === 'melee' || a.type === 'slam')) return true;
    m = { ...m, ...updates[0] };
  }
  return false;
}

// The body's centre 0.95 m over a floor at y 50, the eye EYE_HEIGHT_M over it; the reveal camera at the transform-cam's
// hold, facing +Z.
const BODY = { x: 4, y: 50.95, z: -2 };
const EYE = [BODY.x, BODY.y + EYE_HEIGHT_M, BODY.z];
const REVEAL = transformCamPose([BODY.x, BODY.y, BODY.z], [0, 0, 1], 0.5).position;

/** Mount `el` with the camera at the reveal and the body sampled where the Player's loop would sample it. */
async function mountAtReveal(el) {
  stanceFrame([], BODY, 1 / 60);
  r = await mountR3F(el);
  const cam = r.three().camera;
  cam.position.set(...REVEAL);
  cam.updateMatrixWorld(true);
  return cam;
}

const realStore = useGameStore.getState();
let r = null;
const added = [];
afterEach(async () => {
  if (r) await r.unmount();
  r = null;
  worker.posts.length = 0;
  for (const e of added.splice(0)) ecs.remove(e);
  stance.bodySeen = false;
  cleanup();
  useGameStore.setState({ spawnEnemyProjectile: realStore.spawnEnemyProjectile, damagePlayer: realStore.damagePlayer,
    gameCamera: realStore.gameCamera });
});

describe('the point the AI posts during the roar\'s reveal', () => {
  it('is the body\'s steady eye, so a zombie beside the body reaches it', async () => {
    await mountAtReveal(<AIWorkerSystem />);
    await r.step(8); // the bridge ticks at 15 Hz
    const ticks = worker.posts.filter((m) => m.type === 'TICK');
    expect(ticks.length, 'SETUP: the AI system posted no tick').toBeGreaterThan(0);
    const posted = ticks[ticks.length - 1].playerPos;
    expect(Math.hypot(REVEAL[0] - BODY.x, REVEAL[2] - BODY.z), 'SETUP: the reveal camera must stand metres off the body').toBeGreaterThan(4);
    expect(posted, 'the AI senses the player from somewhere other than the body\'s eye').toEqual(EYE);

    // On the player's floor (a mob's centre 0.5 m over it), a zombie 1.5 m across from the body.
    const zombie = mobAt('zombie', BODY.x + 1.5, BODY.y - 0.95 + 0.5, BODY.z);
    expect(lands(posted, zombie), 'a zombie beside the player cannot swing during the reveal').toBe(true);
    expect(lands(REVEAL, zombie), 'SETUP: from the camera, the zombie beside the body must be out of reach').toBe(false);
  });
});

it('behind the title nothing that hunts is given its turn, and the calm go on grazing', async () => {
  const of = (type, over) => { const e = mobEntity(type, 900 + added.length, new THREE.Vector3(BODY.x + 3, BODY.y, BODY.z)); added.push(ecs.add(Object.assign(e, over))); return e; };
  const husk = of('zombie', { isAggro: true }), cow = of('cow');
  useGameStore.setState({ atTitle: true });
  await mountAtReveal(<AIWorkerSystem />);
  const turns = async () => { worker.posts.length = 0; await r.step(8); return worker.posts.at(-1).mobs.map((m) => m.id); };
  expect(await turns()).toEqual([cow.id]);
  useGameStore.setState({ atTitle: false });
  expect(await turns()).toEqual([husk.id, cow.id]);
});

describe('the worker\'s strikes during the reveal', () => {
  it('an archer\'s arrow is aimed at the height of the body\'s eye, where the archer aimed it', async () => {
    const aimed = [];
    useGameStore.setState({ spawnEnemyProjectile: (pos, target, shot) => aimed.push({ pos, target, shot }) });
    await mountAtReveal(<AIWorkerSystem />);
    expect(typeof worker.live?.onmessage, 'SETUP: the AI system did not listen to its worker').toBe('function');
    // A live mob: a strike whose mob the reply outlived is dropped (game/perfectDodge.js strikesToApply).
    added.push(ecs.add({ isMob: true, id: 'archer', type: 'skeleton', position: { x: BODY.x - 8, y: BODY.y, z: BODY.z + 3 }, health: 50 }));
    worker.live.onmessage({ data: { type: 'TICK_RESULT', updates: [], attacks: [
      { type: 'projectile', id: 'archer', prey: 0, damage: 21, position: [BODY.x - 8, BODY.y, BODY.z + 3], at: [BODY.x, BODY.z] },
    ] } });
    expect(aimed.length, 'SETUP: the archer\'s strike spawned no arrow').toBe(1);
    expect(aimed[0].target, 'the arrow is aimed at another height than the body\'s eye').toEqual(EYE);
    expect(aimed[0].shot, 'the arrow does not carry its archer\'s own blow').toEqual({ damage: 21, owner: 'archer' });
  });
});

describe('an arrow in flight during the reveal', () => {
  it('lands on the body, and passes through the reveal camera without landing', async () => {
    const hits = [];
    useGameStore.setState({ damagePlayer: (amount, source, from, key) => hits.push({ amount, source, key }) });
    await mountAtReveal(<EnemyProjectileSystem />);
    const spawn = useGameStore.getState().spawnEnemyProjectile;
    expect(typeof spawn, 'SETUP: the projectile system did not install its spawner').toBe('function');
    // 6 m off along +x, each flying straight at its point: the one at the camera never comes within 4 m of the body.
    act(() => { spawn([REVEAL[0] + 6, REVEAL[1], REVEAL[2]], REVEAL, { damage: 15, owner: 1 }); }); // the spawn renders the bolt
    await r.step(90);
    expect(hits.length, 'an arrow flying through the reveal camera landed on a body 4.7 m from it').toBe(0);
    act(() => { spawn([EYE[0] + 6, EYE[1], EYE[2]], EYE, { damage: 21, owner: 1 }); });
    await r.step(90);
    expect(hits, 'an arrow flying at the body\'s eye did not land').toEqual([{ amount: 21, source: 'projectile', key: 'mob:1' }]);
  });
});

describe('the player\'s blow during the reveal', () => {
  it('knocks the mob away from the body, not away from the reveal camera', () => {
    stanceFrame([], BODY, 1 / 60);
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(...REVEAL);
    useGameStore.setState({ gameCamera: cam });
    render(<CombatSystem />);
    // A zombie 2.5 m across from the body: away from the body is +x, away from the reveal camera mostly +z.
    const mob = ecs.add({ isMob: true, id: 'struck', type: 'zombie', passive: false, health: 100, maxHealth: 100, xp: 1,
      position: new THREE.Vector3(BODY.x + 2.5, BODY.y - 0.45, BODY.z) });
    added.push(mob);
    GameMethods.damageMob('struck', 5, 'physical', 'player');
    expect(mob.health, 'SETUP: the blow did not land').toBe(95);
    expect(mob.knockback, 'SETUP: the blow set no knockback').toBeTruthy();
    const away = [mob.position.x - BODY.x, mob.position.z - BODY.z];
    const fromCam = [mob.position.x - REVEAL[0], mob.position.z - REVEAL[2]];
    const cos = (a, b) => (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b));
    expect(cos(away, fromCam), 'SETUP: away from the body and away from the camera must differ').toBeLessThan(0.7);
    expect(cos([mob.knockback[0], mob.knockback[2]], away), 'the mob is knocked away from somewhere other than the body').toBeGreaterThan(0.9999);
  });
});
