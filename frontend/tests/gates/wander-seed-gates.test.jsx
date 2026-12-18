// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

/**
 * THE RUN'S SEED REACHES THE AI WORKER'S WANDER (systems/AIWorkerSystem.jsx, workers/ai.worker.js, game/mobWander.js;
 * QUEUE:Q45; DECISIONS item 803). The worker is its own module realm, so game/simRandom.js inside it would hold a
 * fresh seed of its own: the seed has to arrive by message, or a `?seed=` replay replays the spawns but not where an
 * idle mob strolls. Mounted through R3F (tests/gates/_r3f.jsx) with the Web Worker stubbed, the AI bridge's tick is
 * read for the seed it posts, then the real worker (its `self` shimmed) re-rolls an idle mob's wander on that tick:
 * the same seed twice gives the same strolls, another seed another.
 *
 * Mutation-Proof: via scripts/dev/mutate.sh, 2 tests, each observed RED:
 *   W1 the bridge posts a null seed (the wander back on Math.random) -> both tests
 *   W2 the worker drops the posted seed -> "one seed replays an idle mob's strolls, another moves them"
 *
 * NOT CHECKED HERE: a whole night replayed to one state (QUEUE:Q45's node replay).
 */
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('../../src/SoundManager', () => ({ useGameSounds: () => ({ playHit: () => {} }) }));
const worker = vi.hoisted(() => ({ posts: [] }));
vi.mock('../../src/workers/ai.worker.js?worker', () => ({
  default: class FakeAIWorker {
    postMessage(m) { worker.posts.push(m); }
    terminate() {}
  },
}));
const { mountR3F } = await import('./_r3f.jsx');
const { AIWorkerSystem } = await import('../../src/systems/AIWorkerSystem.jsx');
const { setSimSeed } = await import('../../src/game/simRandom.js');

let r = null;
afterEach(async () => {
  if (r) await r.unmount();
  r = null;
  worker.posts.length = 0;
  cleanup();
});

/** The seed the mounted AI bridge posts on its ticks while the run's seed is `seed`. */
async function postedSeed(seed) {
  setSimSeed(seed);
  r = await mountR3F(<AIWorkerSystem />);
  await r.step(8); // the bridge ticks at 15 Hz
  const ticks = worker.posts.filter((m) => m.type === 'TICK');
  expect(ticks.length, 'SETUP: the AI system posted no tick').toBeGreaterThan(0);
  const seeds = new Set(ticks.map((t) => t.wanderSeed));
  await r.unmount();
  r = null;
  worker.posts.length = 0;
  expect(seeds.size, 'one run posts one seed').toBe(1);
  return [...seeds][0];
}

/** Ten wander re-rolls of one idle mob through the real worker, on `wanderSeed`: where it set out for each time. */
async function strolls(wanderSeed) {
  const replies = [];
  let onmessage;
  vi.stubGlobal('self', { postMessage: (m) => replies.push(m), set onmessage(fn) { onmessage = fn; }, get onmessage() { return onmessage; } });
  vi.resetModules();
  await import('../../src/workers/ai.worker.js');
  let mob = { id: 7, passive: true, x: 0, y: 50, z: 0, targetX: 0, targetZ: 0, isMoving: false, isAggro: false,
    lastAttackTime: 0, windupUntil: 0, damage: 0, type: 'pig', moveTimer: 0, speed: 1, rotation: 0, health: 10,
    maxHealth: 10, heightGrid: null, wanderRoll: 0 };
  const out = [];
  for (let k = 0; k < 10; k++) {
    onmessage({ data: { type: 'TICK', playerPos: [500, 50, 500], now: 1000 + k, delta: 0.016, mobs: [mob], wanderSeed } });
    const u = replies[replies.length - 1].updates[0];
    out.push([u.targetX, u.targetZ].map((v) => +v.toFixed(3)));
    mob = { ...mob, moveTimer: 0, wanderRoll: u.wanderRoll };
  }
  vi.unstubAllGlobals();
  return out;
}

describe('the run\'s seed in the AI worker', () => {
  it('the AI bridge posts the run\'s seed on every tick', async () => {
    expect(await postedSeed(11)).toBe('sim:11');
    expect(await postedSeed(12)).toBe('sim:12');
  });

  it('one seed replays an idle mob\'s strolls, another moves them', async () => {
    const a = await postedSeed(11);
    const b = await postedSeed(12);
    const first = await strolls(a);
    expect(new Set(first.map(String)).size, 'SETUP: the mob must stroll to more than one place').toBeGreaterThan(1);
    expect(await strolls(a)).toEqual(first);
    expect(await strolls(b)).not.toEqual(first);
  });
});
