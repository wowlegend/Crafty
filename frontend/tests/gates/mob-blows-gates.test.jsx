// @vitest-environment jsdom
// What a monster's blow does to a player who built something, stood somewhere or froze it: the real AI bridge
// (systems/AIWorkerSystem.jsx) and the real brain (workers/ai.worker.js) in this process, tick for tick, on ground the
// game's own index reads. The player is still, and what they would lose is written down instead of taken.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { G, builtLand, hut } from '../_support/builtLand.js';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const brain = vi.hoisted(() => ({ think: null, live: null, replies: [] }));
vi.mock('../../src/workers/ai.worker.js?worker', () => ({
  default: class {
    constructor() { brain.live = this; }
    postMessage(m) { brain.think({ data: structuredClone(m) }); this.onmessage({ data: brain.replies.pop() }); }
    terminate() {}
  },
}));
const { mountR3F } = await import('./_r3f.jsx');
const { AIWorkerSystem } = await import('../../src/systems/AIWorkerSystem.jsx');
const { useGameStore } = await import('../../src/store/useGameStore');
const { stanceFrame } = await import('../../src/game/combatStance.js');
const { stance } = await import('../../src/game/stanceState.js');
const { tickWorldClock, worldNow } = await import('../../src/game/worldClock.js');
const { mobEntity } = await import('../../src/game/mobTypes.js');
const { ecs } = await import('../../src/ecs/world');
const THREE = await import('three');

beforeAll(async () => {
  vi.stubGlobal('self', { postMessage: (m) => brain.replies.push(m), set onmessage(fn) { brain.think = fn; } });
  await import('../../src/workers/ai.worker.js');
  return () => vi.unstubAllGlobals();
});

const was = useGameStore.getState();
const mobs = [];
let scene = null, wall = 1_000_000;
afterEach(async () => {
  await scene?.unmount();
  scene = null;
  for (const e of mobs.splice(0)) ecs.remove(e);
  stance.bodySeen = false;
  useGameStore.setState({ getMobFloor: was.getMobFloor, getMobGroundLevel: was.getMobGroundLevel, damagePlayer: was.damagePlayer, spawnEnemyProjectile: was.spawnEnemyProjectile });
});

/** A monster at (x, z), its feet `up` over the floor, already after the player. */
function foe(type, x, z, { up = 0, ...more } = {}) {
  const e = ecs.add(Object.assign(mobEntity(type, 100 + mobs.length, new THREE.Vector3(x, G + up + 0.5, z)), { isAggro: true, ...more }));
  mobs.push(e);
  return e;
}

/** `seconds` of a player standing at (x, z) on `ground`: what each blow took and from whom. `each` runs every frame. */
async function stand(ground, [x, z, up = 0], seconds, { hz = 30, each = null, el = <AIWorkerSystem /> } = {}) {
  const hits = [];
  useGameStore.setState({ getMobFloor: ground.floorAt, getMobGroundLevel: ground.topAt, damagePlayer: (n, kind, _from, key) => { hits.push({ n, kind, key, at: worldNow() }); } });
  const body = { x, y: G + up + 0.95, z };
  scene ??= await mountR3F(el);
  for (let i = 0; i < seconds * hz; i++) {
    wall += 1000 / hz;
    tickWorldClock(wall);
    stanceFrame([], body, 1 / hz);
    each?.(i / hz);
    await scene.step(1, 1 / hz);
  }
  return hits;
}

const KINDS = ['zombie', 'emberhusk', 'duskhound', 'skitterling', 'moss_brute'];

describe('a wall stops a monster\'s blow', () => {
  it('in a sealed hut nobody outside hurts you, in the middle of it or with your back to its wall', async () => {
    for (const high of [2, 3]) {
      for (const spot of [[0.5, 0.5], [1.55, 0.5]]) {
        for (const type of KINDS) {
          const e = foe(type, 6, 0.8);
          expect(await stand(builtLand(hut({ high })), spot, 10), `${type}, walls ${high} high, at ${spot}`).toEqual([]);
          expect(Math.hypot(e.position.x - spot[0], e.position.z - spot[1]), `SETUP: the ${type} never came to the wall`).toBeLessThan(5);
          ecs.remove(mobs.pop());
        }
      }
    }
  });

  it('and on open ground, over a fence, up a step, round a corner or through a doorway every one of them does', async () => {
    const fence = [], corner = [];
    for (let i = -25; i <= 25; i++) fence.push([2, 0, i]);
    for (let i = -25; i <= 1; i++) for (let y = 0; y < 3; y++) corner.push([2, y, i]);
    const places = {
      'open ground': [builtLand(), [0.5, 0.5]],
      'a fence': [builtLand(fence), [1.5, 0.5]],
      'a step': [builtLand([], (x) => (x >= 2 ? 1 : 0)), [1.4, 0.5]],
      'a hillside': [builtLand([], (x) => Math.max(-3, Math.min(6, x))), [0.5, 0.5]],
      'a corner': [builtLand(corner), [1.5, 1.4]],
      'a doorway': [builtLand(hut({ high: 3, open: (x, z) => x === 2 && z === 0 })), [0.5, 0.5]],
    };
    for (const [where, [ground, spot]] of Object.entries(places)) {
      for (const type of KINDS) {
        const e = foe(type, 7, 0.8, { up: ground.topAt(7, 0.8) - G });
        const hits = await stand(ground, spot, 10);
        expect(hits.length, `${type}, ${where}: stopped at ${e.position.x.toFixed(1)}, ${e.position.z.toFixed(1)}`).toBeGreaterThan(1);
        ecs.remove(mobs.pop());
      }
    }
  });

  it('a spider still climbs in, and bites once nothing is between you', async () => {
    foe('spider', 6, 0.8);
    expect((await stand(builtLand(hut({ high: 3 })), [0.5, 0.5], 12)).length).toBeGreaterThan(0);
  });
});
