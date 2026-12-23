// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { mountBoss } from '../_support/mountBoss.jsx';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
// drei resolves its own copy of the fiber, whose hooks see no root here; the outline draws nothing this gate reads.
vi.mock('../../src/render/Outlines.jsx', () => ({ Outlines: () => null }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/**
 * A RISEN DRAGON'S DIVE-BOMB COMES DOWN ON ITS DISC, in the real BossEntity frame loop (R3F createRoot, frameloop
 * 'never').
 *
 * The dive-bomb is the first trick a returning dragon learns (game/dragonMoves.js LEARNED): from high in the air it marks
 * the player's feet with a disc, flies down onto it through the windup and breaks the ground there. Its promise is the
 * disc: the body lands where the disc was drawn, a player still on the disc is hit, and a player who left it is not. The
 * dragon starts high and far (phase 0, unpinned, tier 1) at bearings each trial turns, and the frames step the world
 * clock; the frame the move resolves is read for the body's place and the hit.
 *
 * Mutation-Proof: via scripts/dev/mutate.sh against src/render/BossEntity.jsx, observed RED:
 *   MB2 the dive-bomb does not fly to its mark ('DRAGON_MOVES[rec.move].flyToAim)' cut to 'false)')
 *   MB3 the flight is not paced to the windup ('arriveIn = Math.max(' cut to 'arriveIn = 0 * Math.max(')
 */
const GROUND = 20;
const PLAYER_EYE_M = 1.62;
const LANDED_Y = 0.8;
const TRIALS = 8;
const FRAMES = 200;
const SOURCE = 'Shadow Dragon Dive-Bomb';

let boss, bossCombat, resetBossCombat, posRef;
const hits = [];
const frame = () => boss.frame();

beforeAll(async () => {
  boss = await mountBoss({ bossPhase: 0, bossTier: 1, ground: GROUND, eye: PLAYER_EYE_M,
    storeState: { damagePlayer: (amount, source) => { hits.push(source); } } });
  ({ bossCombat, resetBossCombat, posRef } = boss);
});
afterAll(() => boss.unmount());

/** One dive-bomb from a dragon 12 m off and 13 m up at bearing `a`; `stepOff` is how far the player walks during its
 *  windup. Returns the aim, the body where the move resolved, and the dive-bomb hits that frame. */
async function oneDive(a, stepOff) {
  const camera = boss.camera;
  resetBossCombat(bossCombat);
  bossCombat.pinned = false;
  bossCombat.step = 5; // the last of its sky's programme, which a risen dragon makes a dive-bomb
  posRef.current = [Math.sin(a) * 12, GROUND + 13, Math.cos(a) * 12];
  camera.position.set(0, GROUND + PLAYER_EYE_M, 0);
  let aim = null;
  for (let f = 0; f < FRAMES; f++) {
    const wasDive = bossCombat.move === 'diveBomb';
    hits.length = 0;
    await frame();
    if (!wasDive && bossCombat.move === 'diveBomb') {
      aim = { x: bossCombat.aimX, y: bossCombat.aimY, z: bossCombat.aimZ };
      camera.position.x += stepOff;
    }
    if (wasDive && bossCombat.move !== 'diveBomb') {
      const p = posRef.current;
      return { aim, body: { x: p[0], y: p[1], z: p[2] }, hit: hits.filter((s) => s === SOURCE).length };
    }
  }
  return { aim, body: null, hit: 0 };
}

describe('a risen dragon dive-bombing from the air, unpinned', () => {
  it('lands on the disc as the windup ends and hits a player who stays on it, at every bearing', async () => {
    const misses = [];
    for (let k = 0; k < TRIALS; k++) {
      const r = await oneDive((k / TRIALS) * Math.PI * 2, 0);
      if (!r.aim || !r.body) { misses.push(`trial ${k}: no dive-bomb resolved in ${FRAMES} frames`); continue; }
      const off = Math.hypot(r.body.x - r.aim.x, r.body.z - r.aim.z);
      const up = Math.abs(r.body.y - (r.aim.y + LANDED_Y));
      if (off > 1 || up > 1) misses.push(`trial ${k}: body ${off.toFixed(2)} m off the mark, ${up.toFixed(2)} m off its height`);
      if (r.hit !== 1) misses.push(`trial ${k}: ${r.hit} dive-bomb hits on a player standing on the disc`);
    }
    expect(misses).toEqual([]);
  });

  it('still lands on the disc, and misses a player who walked 6 m off it', async () => {
    const r = await oneDive(Math.PI / 3, 6);
    expect(r.aim, 'SETUP: no dive-bomb began').not.toBeNull();
    expect(r.body, 'SETUP: the dive-bomb never resolved').not.toBeNull();
    expect(Math.hypot(r.body.x - r.aim.x, r.body.z - r.aim.z)).toBeLessThanOrEqual(1);
    expect(r.hit).toBe(0);
  });
});
