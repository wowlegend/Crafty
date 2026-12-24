// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { mountBoss } from '../_support/mountBoss.jsx';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
// drei resolves its own copy of the fiber, whose hooks see no root here; the outline draws nothing this gate reads.
vi.mock('../../src/render/Outlines.jsx', () => ({ Outlines: () => null }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// A phase breaking and the dragon's takeoff throw the player back and take no health (game/dragonMoves.ts, `hit: 0`), in
// the real BossEntity frame loop: a blow of 0 handed to damagePlayer took 1, with the red flash and the cry of a real hit.
const GROUND = 20;
const EYE = 1.62;
const hits = [];
const shoves = [];
let boss;

beforeAll(async () => {
  boss = await mountBoss({ bossPhase: 1, bossTier: 0, ground: GROUND, eye: EYE, storeState: {
    damagePlayer: (amount, source) => { hits.push({ amount, source }); },
    playerRigidBodyRef: { current: { applyImpulse: (shove) => { shoves.push(shove); } } },
  } });
});
afterAll(() => boss.unmount());

describe('what throws the player and does not hurt', () => {
  it.each(['rage', 'takeoff'])('the %s', async (move) => {
    const { bossCombat, resetBossCombat, posRef, camera } = boss;
    resetBossCombat(bossCombat);
    bossCombat.stance = 'ground';
    bossCombat.stanceUntil = move === 'takeoff' ? 0 : Infinity;
    bossCombat.enraged = move === 'rage';
    posRef.current = [0, GROUND + 0.8, 0];
    camera.position.set(3, GROUND + EYE, 0);
    hits.length = 0; shoves.length = 0;
    let began = false;
    for (let f = 0; f < 200 && !(began && bossCombat.move !== move); f++) {
      await boss.frame();
      began ||= bossCombat.move === move;
    }
    expect(began, `SETUP: no ${move} began`).toBe(true);
    expect(shoves.length, `SETUP: the ${move} reached nobody`).toBe(1);
    expect(hits).toEqual([]);
  });
});
