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
const { EnemyProjectileSystem } = await import('../../src/systems/EnemyProjectileSystem.jsx');
const { MobHazardSystem } = await import('../../src/systems/MobHazardSystem.tsx');
const { clearHazards } = await import('../../src/game/mobHazards.ts');
const { lineOpen } = await import('../../src/combat/blowPath.ts');
const { scaledStats } = await import('../../src/night/encounters.js');
const { useGameStore } = await import('../../src/store/useGameStore');
const { stanceFrame } = await import('../../src/game/combatStance.js');
const { stance } = await import('../../src/game/stanceState.js');
const { tickWorldClock, worldNow } = await import('../../src/game/worldClock.js');
const { slideMob } = await import('../../src/game/mobSlide.js');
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
let scene = null, wall = 1_000_000, land = null, lands = 0;
/** The bridge, the arrows and the marks on the ground, which all stop at the same walls. */
const blocked = (a, b) => !lineOpen(land.floorAt, a.x, a.y, a.z, b.x, b.y, b.z);
const monsters = <><AIWorkerSystem /><EnemyProjectileSystem blocked={blocked} /><MobHazardSystem blocked={blocked} /></>;
afterEach(async () => {
  await scene?.unmount();
  scene = null;
  for (const e of mobs.splice(0)) ecs.remove(e);
  stance.bodySeen = false;
  useGameStore.setState({ getMobFloor: was.getMobFloor, getMobGroundLevel: was.getMobGroundLevel, getGroundRev: was.getGroundRev, damagePlayer: was.damagePlayer, spawnEnemyProjectile: was.spawnEnemyProjectile });
});

/** A monster at (x, z), its feet `up` over the floor, already after the player. */
function foe(type, x, z, { up = 0, ...more } = {}) {
  const e = ecs.add(Object.assign(mobEntity(type, 100 + mobs.length, new THREE.Vector3(x, G + up + 0.5, z)), { isAggro: true, ...more }));
  mobs.push(e);
  return e;
}

/** `seconds` of a player standing at (x, z) on `ground`: what each blow took and from whom. `each` runs every frame. */
async function stand(ground, [x, z, up = 0], seconds, { hz = 30, each = null } = {}) {
  const hits = [];
  if (land !== ground) { land = ground; lands += 1; }
  clearHazards();
  useGameStore.setState({ getMobFloor: ground.floorAt, getMobGroundLevel: ground.topAt, getGroundRev: () => lands * 1e6 + ground.rev(), damagePlayer: (n, kind, _from, key) => { hits.push({ n, kind, key, at: worldNow() }); } });
  const body = { x, y: G + up + 0.95, z };
  scene ??= await mountR3F(monsters);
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
          const roof = type === 'emberhusk'; // its fire is thrown over a wall
          expect(await stand(builtLand(hut({ high, roof })), spot, 10), `${type}, walls ${high} high, at ${spot}`).toEqual([]);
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

describe('a double swipe', () => {
  it('lands with both hands on whoever stands there', async () => {
    for (const type of ['zombie', 'emberhusk']) {
      foe(type, 2, 0.5);
      const hits = (await stand(builtLand(), [0.5, 0.5], 40)).filter((h) => h.kind === 'melee');
      expect(hits.some((h, i) => i && h.at - hits[i - 1].at < 500), `SETUP: the ${type} never struck twice`).toBe(true);
      vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] });
      useGameStore.setState({ isAlive: true, maxHealth: 1e6, playerHealth: 1e6, _spawnTime: 0, damageLockouts: {}, isPlayerInvincible: null });
      let felt = 0;
      for (const h of hits) {
        vi.setSystemTime(1e9 + h.at);
        const had = useGameStore.getState().playerHealth;
        was.damagePlayer(h.n, h.kind, [2, 0, 0.5], h.key);
        if (useGameStore.getState().playerHealth < had) felt++;
      }
      vi.useRealTimers();
      expect([type, felt]).toEqual([type, hits.length]);
      ecs.remove(mobs.pop());
    }
  });
});

describe('an archer', () => {
  it('with a wall between you comes round it and shoots', async () => {
    const screen = [];
    for (let i = -3; i <= 3; i++) for (let y = 0; y < 3; y++) screen.push([5, y, i]);
    const ground = builtLand(screen);
    const e = foe('skeleton', 10.5, 0.6);
    const hits = await stand(ground, [0.5, 0.5], 25);
    expect(hits.length, `it stopped at ${e.position.x.toFixed(1)}, ${e.position.z.toFixed(1)}`).toBeGreaterThan(2);
  });
  it('that can find no way to see you does not stand drawing its bow', async () => {
    const ground = builtLand(hut({ high: 3, roof: true }));
    const e = foe('skeleton', 10.5, 0.6);
    let drew = 0;
    expect(await stand(ground, [0.5, 0.5], 15, { each: () => { if (e.act === 'shoot') drew++; } })).toEqual([]);
    expect(drew).toBe(0);
  });
  it('hits as hard as its land makes it, and a volley lands every arrow', async () => {
    const { damage } = scaledStats('skeleton', 4);
    expect(damage, 'SETUP').toBeGreaterThan(15);
    const ground = builtLand();
    const [a, b] = [foe('skeleton', 10, 0.6, { damage }), foe('skeleton', 10, 1.2, { damage })];
    const hits = await stand(ground, [0.5, 0.5], 3);
    expect(hits.slice(0, 2).map((h) => [h.n, h.kind, h.key])).toEqual([[damage, 'projectile', `mob:${a.id}`], [damage, 'projectile', `mob:${b.id}`]]);
  });
});

describe('a spider\'s leap', () => {
  /** A spider in the air at a player in the open, a moment before it can bite. */
  const leaping = async () => {
    const e = foe('spider', 6.4, 0.5);
    const ground = builtLand();
    for (let i = 0; i < 240 && !(e.rushing && e.position.x < 4); i++) await stand(ground, [0.5, 0.5], 1 / 30);
    expect(e.rushing, 'SETUP: it never leapt').toBe(true);
    return { e, ground };
  };
  it('bites whoever it comes down on', async () => {
    const { e, ground } = await leaping();
    expect(await stand(ground, [0.5, 0.5], 0.4)).toMatchObject([{ key: `mob:${e.id}` }]);
  });
  it('comes to nothing when a blow meets it in the air', async () => {
    const { e, ground } = await leaping();
    slideMob(e, 1, 0, 0.1, worldNow());
    expect(await stand(ground, [0.5, 0.5], 0.4)).toEqual([]);
  });
});

describe('a monster frozen by your ice', () => {
  it('neither strikes, walks nor turns until it lets go, and the blow it was winding up is lost', async () => {
    const e = foe('zombie', 2.4, 0.5);
    const ground = builtLand();
    for (let i = 0; i < 60 && !(e.windupUntil > worldNow()); i++) await stand(ground, [0.5, 0.5], 1 / 30);
    expect(e.windupUntil, 'SETUP: it never wound up').toBeGreaterThan(worldNow());
    Object.assign(e, { spellSlowMult: 0, spellSlowUntil: worldNow() + 5000 });
    const before = [e.position.x, e.position.z, e.rotation];
    expect(await stand(ground, [2.4, 2.8], 4.8)).toEqual([]);
    expect([e.position.x, e.position.z, e.rotation]).toEqual(before);
    expect((await stand(ground, [0.5, 0.5], 4)).length).toBeGreaterThan(0);
  });
});
