import { describe, it, expect, beforeAll } from 'vitest';
import { buildMobPayload, applyMobUpdate } from '../../src/game/mobStateSync.js';
import { MARCHER_SENSE_M, marching } from '../../src/game/mobArchetypes.js';
import { ROUT, routPoint } from '../../src/night/siegeDirector.js';

/**
 * A SIEGE MARCHER KEEPS TO THE HEARTH UNTIL IT IS STRUCK, driven through the real worker tick (src/workers/ai.worker.js).
 * J1 on 561c11e8 played a night with 100 s engaged and the flame never moved: every marcher that passed within 6 m of a
 * player on the march line turned on them, and the pack alert pulled the rest of its wave.
 *
 * Mutation-Proof: via scripts/dev/mutate.sh, each observed RED:
 *   M1 the worker's sense read as senseFor(archetype, false) -> "walks past a player beyond arm's length" and "a fight
 *      beside it does not pull it" (the pack alert sets it aggro, and its arm's-length leash lets go the same tick)
 *   M2 marching() ignoring health -> "a struck marcher turns on the player"
 *   M3 the worker's sense read without the rout (entity.routed === true dropped) -> "no marcher in the ward closes on a
 *      player risen at the light" (the struck one beside the player swings at once)
 */
const posted = [];
let onmessage;
beforeAll(async () => {
  globalThis.self = { postMessage: (m) => posted.push(m), set onmessage(fn) { onmessage = fn; }, get onmessage() { return onmessage; } };
  await import('../../src/workers/ai.worker.js');
});

const PY = 50;
const mob = (id, x, z, over = {}) => ({
  id, passive: false, type: 'zombie', position: { x, y: PY, z },
  isAggro: false, isMoving: false, targetX: x, targetZ: z,
  lastAttackTime: 0, windupUntil: 0, damage: 8, moveTimer: 0,
  speed: 1, rotation: 0, health: 20, maxHealth: 20, ...over,
});
const marcher = (id, x, z, over = {}) => mob(id, x, z, { siegeRole: 'marcher', marchX: -20, marchZ: 0, ...over });

function step(entities, now = 1000) {
  posted.length = 0;
  const mobs = entities.map((e) => buildMobPayload(e, { speed: e.speed }));
  onmessage({ data: { type: 'TICK', playerPos: [0, PY, 0], now, delta: 0.1, mobs, captureSeed: null } });
  const r = posted[posted.length - 1];
  for (const u of r.updates) applyMobUpdate(entities.find((e) => e.id === u.id), u);
  return r;
}
function tick(entities, now = 1000) {
  step(entities, now);
  return Object.fromEntries(entities.map((e) => [e.id, e.isAggro]));
}

describe('a siege marcher on its way to the brazier', () => {
  it('is a marcher while tagged, anchored and unhurt', () => {
    expect(marching({ siege: true, marchX: 1, health: 20, maxHealth: 20 })).toBe(true);
    expect(marching({ siege: true, marchX: 1, health: 19, maxHealth: 20 })).toBe(false);
    expect(marching({ siege: true, marchX: null, health: 20, maxHealth: 20 })).toBe(false);
    expect(marching({ siege: false, marchX: 1, health: 20, maxHealth: 20 })).toBe(false);
  });

  it('walks past a player beyond arm\'s length, and fights one in its way', () => {
    expect(tick([marcher('far', MARCHER_SENSE_M + 1.5, 0)]).far).toBe(false);
    expect(tick([marcher('near', MARCHER_SENSE_M - 0.5, 0)]).near).toBe(true);
    expect(tick([mob('day', MARCHER_SENSE_M + 1.5, 0)]).day, 'a mob that is not marching keeps its full sense').toBe(true);
  });

  it('a struck marcher turns on the player with its full sense', () => {
    expect(tick([marcher('hurt', 12, 0, { health: 15 })]).hurt).toBe(true);
  });

  it('a fight beside it does not pull it from the march, though it pulls a mob that is not marching', () => {
    const fighting = mob('fighting', 19, 0, { isAggro: true });
    const out = tick([fighting, marcher('passing', 22, -3), mob('packmate', 22, 3)]);
    expect(out.fighting).toBe(true);
    expect(out.passing, 'an unhurt marcher 4 m from the fight').toBe(false);
    expect(out.packmate, 'SETUP: a mob past its own 20 m sense, pulled by the pack alert').toBe(true);
  });
});

describe('a player risen at a light among the siege (W3-A N8, registry REVIEW:w3a-n8:siege-rout-at-respawn)', () => {
  it('no marcher in the ward closes on a player risen at the light, through the rout\'s 8 s', () => {
    // The light is where the player rose (0, 0). Inside the ward: one struck and mid-swing at arm's length (the one that
    // killed), one aggro at 3 m, two marching at 7 and 12 m. Each tick the director points each at its run-to point, as
    // night/siegeRun.js routs() does; the real worker moves them.
    const ring = [
      marcher('killer', 1.2, 0.3, { health: 9, isAggro: true, windupUntil: 1050, lastAttackTime: 0 }),
      marcher('aggro', -2.5, 1.5, { health: 14, isAggro: true }),
      marcher('east', 0.5, 7),
      marcher('north', -8, -9),
    ];
    for (const e of ring) {
      expect(Math.hypot(e.position.x, e.position.z), `SETUP: ${e.id} is outside the ward`).toBeLessThan(ROUT.radiusM);
      e.speed = 3;
      e.routed = true;
    }
    const start = Object.fromEntries(ring.map((e) => [e.id, Math.hypot(e.position.x, e.position.z)]));
    const closest = { ...start };
    let blows = 0;
    for (let t = 1000; t < 1000 + ROUT.ms; t += 100) {
      for (const e of ring) {
        const r = routPoint(e.position.x, e.position.z, { x: 0, z: 0 });
        e.marchX = r.x;
        e.marchZ = r.z;
      }
      blows += step(ring, t).attacks.length;
      for (const e of ring) closest[e.id] = Math.min(closest[e.id], Math.hypot(e.position.x, e.position.z));
    }
    expect(blows, 'a routed marcher struck the risen player').toBe(0);
    for (const e of ring) {
      expect(closest[e.id], `${e.id} came closer than it stood at the rise`).toBeGreaterThanOrEqual(start[e.id] - 1e-6);
      expect(e.isAggro, `${e.id} still chases the risen player`).toBe(false);
    }
    expect(Math.min(...ring.map((e) => Math.hypot(e.position.x, e.position.z))), 'SETUP: the rout moved nobody away').toBeGreaterThan(10);
  });
});
