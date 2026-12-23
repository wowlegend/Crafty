// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { BOSS_HIDE } from '../game/bossCombat.js';
import { render, renderHook, cleanup, act } from '@testing-library/react';
// CombatSystem's mob-hit sound comes from the SoundProvider the app mounts; the dragon's hit sound goes through the store.
vi.mock('../SoundManager', () => ({ useGameSounds: () => ({ playHit: () => {} }) }));
import { useGameStore } from '../store/useGameStore.jsx';
import { useBossSystem } from '../world/bossSystem.js';
import { CombatSystem } from './CombatSystem.jsx';
import { GameMethods } from '../GameMethods';
import { bossCombat, bossTargets, resetBossCombat, BOSS_TARGET_ID } from '../game/bossCombat.js';
import { applyZoneEffects, BURN_TICK } from '../game/elementZones.js';
import { stepSquad, ALLY_DPS_HIT } from '../game/squadAI.js';
import { makeHurl, stepHurlChunked, HURL_DAMAGE } from '../game/hurl.js';
import { makeBurnManager } from '../game/burnManager.js';
import { STAGGER_MS } from '../game/perfectDodge.js';
import { worldNow, tickWorldClock } from '../game/worldClock.js';

// THE DRAGON ON THE ONE DAMAGE PATH, A SEEDED STORE PROBE (reset plan row 25; DECISIONS 2026-10-30 item 126). The real
// boss hook (damageBoss) and the real CombatSystem (damageMob, which routes the dragon's id to damageBoss) are mounted
// over a restored fight at 300 HP; the dragon's record stands at a known place; then each way the Aspect kits deal
// damage is driven through the pure step its system runs, with the target list its system builds (bossTargets), and
// the HP read back from the hook. The systems' own wiring (HurlSystem, SquadAISystem, ElementZoneSystem, the spell's
// burn in EnhancedMagicSystem) runs in the browser: tests/e2e/dragon-fight.spec.js.
//
// Mutation-Proof: via scripts/dev/mutate.sh, each observed RED, an identity mutant (a comment edit) GREEN:
//   P1 damageMob does not route the dragon's id (CombatSystem.jsx) -> every case
//   P2 the route ignores the source (damageBoss(damage)) -> "an ally's hit is never a riposte"
//   P3 hitDragon returns the record after the fight is over -> "a burn stops when the fight is over"
//   P4 damageBoss skips the riposte (world/bossSystem.js) -> "a burn ticks on it, the player's damage: the riposte ..."
//   HS hitDragon freezes the world for any of the player's sources, a burn tick included (isPlayerSource for
//      isDirectPlayerHit) -> "only the player's direct hit freezes the world"
const GROUND_ONLY = { groundOnly: true };
const AT = { x: 40, y: 20, z: 40 };

let hook;
const hp = () => hook.result.current.bossHealth;
const settle = () => act(() => { hook.rerender(); });

beforeEach(() => {
  vi.useFakeTimers();
  useGameStore.setState({ bossHealth: 300, bossActive: true, bossDefeated: false, bossTier: 0, gameWon: false,
    isCaptureMode: false, hitstopUntil: 0, hitstopStart: 0, addNotification: vi.fn(), juiceIntensity: 1,
    playerPosition: { x: 0, y: 60, z: 0 }, getMobGroundLevel: null });
  hook = renderHook(() => useBossSystem(9));
  render(<CombatSystem setDamageNumbers={() => {}} setShockwaves={() => {}} damageId={{ current: 0 }} />);
  resetBossCombat(bossCombat);
  Object.assign(bossCombat, { active: true, health: 300, airborne: false });
  Object.assign(bossCombat.position, AT);
});
afterEach(() => { cleanup(); vi.useRealTimers(); resetBossCombat(bossCombat); useGameStore.setState({ hitstopUntil: 0 }); });

describe('each Aspect kit lowers the dragon\'s HP through damageMob', () => {
  it('PRESENCE: the probe reads the hook\'s HP, and a direct damageBoss moves it', () => {
    expect(hp()).toBe(300);
    act(() => { useGameStore.getState().damageBoss(7 * BOSS_HIDE, 'player'); });
    settle();
    expect(hp()).toBe(293);
  });

  it('an element zone burns it while it stands in the zone (a hazard: no riposte)', () => {
    bossCombat.staggerUntil = worldNow() + STAGGER_MS;
    act(() => applyZoneEffects([{ kind: 'burning', pos: { x: AT.x + 3, y: AT.y, z: AT.z }, radius: 2.5 }],
      bossTargets([], bossCombat, GROUND_ONLY), GameMethods.damageMob));
    settle();
    expect(hp()).toBeCloseTo(300 - BURN_TICK / BOSS_HIDE, 1);
  });

  it('a squad ally beside it strikes it (an ally\'s hit is never a riposte)', () => {
    bossCombat.staggerUntil = worldNow() + STAGGER_MS;
    const ally = { id: 1, position: { x: AT.x + 3, y: AT.y, z: AT.z }, lastAllyAttack: 0 };
    const { attacks } = stepSquad([ally], bossTargets([], bossCombat, GROUND_ONLY), { x: AT.x + 6, y: AT.y, z: AT.z }, 10, true);
    expect(attacks).toEqual([{ id: 1, targetId: BOSS_TARGET_ID }]);
    act(() => { for (const at of attacks) GameMethods.damageMob(at.targetId, ALLY_DPS_HIT, 'physical', 'ally'); });
    settle();
    expect(hp()).toBeCloseTo(300 - ALLY_DPS_HIT / BOSS_HIDE, 1);
  });

  it('an ally\'s killing blow wins the fight for the player: the XP, the defeat and the win', () => {
    // The squad is the player's doing, so the dragon's kill pays whoever lands the last blow (DECISIONS item 769).
    const grantXP = vi.fn();
    const markGameWon = vi.fn();
    const keep = GameMethods.grantXP;
    const before = useGameStore.getState();
    GameMethods.grantXP = grantXP;
    useGameStore.setState({ markGameWon, addToInventory: vi.fn() });
    try {
      act(() => { useGameStore.setState({ bossHealth: ALLY_DPS_HIT / BOSS_HIDE }); });
      settle();
      act(() => { GameMethods.damageMob(BOSS_TARGET_ID, ALLY_DPS_HIT, 'physical', 'ally'); });
      settle();
      expect(hp(), 'SETUP: the ally\'s blow did not bring the dragon to 0').toBe(0);
      expect(grantXP, 'an ally\'s killing blow paid the player no XP').toHaveBeenCalledTimes(1);
      expect(useGameStore.getState().bossDefeated, 'an ally\'s killing blow did not defeat the dragon').toBe(true);
      expect(markGameWon, 'an ally\'s killing blow did not win the run').toHaveBeenCalledTimes(1);
    } finally {
      GameMethods.grantXP = keep;
      // The kill's beat (hitstop, slow motion, bloom, the dying dragon, the tier) would carry into the next case.
      const keys = ['dangerLevel', 'hitstopUntil', 'hitstopStart', 'slowMoStart', 'dragonDying', 'bloomSpikeUntil', 'bossTier', 'victoryPending'];
      useGameStore.setState(Object.fromEntries(keys.map((k) => [k, before[k]])));
    }
  });

  it('a hurled block flying at it hits it, in the air too', () => {
    bossCombat.airborne = true;
    const h = makeHurl({ x: AT.x - 6, y: AT.y, z: AT.z }, { x: 1, y: 0, z: 0 });
    h.velocity.y = 0;
    let r = { done: false, hit: null };
    for (let i = 0; i < 120 && !r.done; i++) r = stepHurlChunked(h, 1 / 60, bossTargets([], bossCombat));
    expect(r.hit?.id).toBe(BOSS_TARGET_ID);
    act(() => { GameMethods.damageMob(r.hit.id, HURL_DAMAGE, 'fire'); });
    settle();
    expect(hp()).toBeCloseTo(300 - HURL_DAMAGE / BOSS_HIDE, 1);
  });

  it('a burn ticks on it, the player\'s damage: the riposte applies while it is staggered', () => {
    const burns = makeBurnManager();
    // The frame loop as the game runs it: the world clock ticks, then the spell system pumps the burns.
    const frames = (ms) => act(() => {
      for (let t = 0; t < ms; t += 20) { vi.advanceTimersByTime(20); tickWorldClock(performance.now()); burns.pump(); }
    });
    tickWorldClock(performance.now());
    burns.start(BOSS_TARGET_ID, 2, 10, () => GameMethods.damageMob);
    frames(1000);
    settle();
    expect(hp()).toBeCloseTo(300 - 10 / BOSS_HIDE, 1);
    bossCombat.staggerUntil = worldNow() + 60000;
    frames(1000);
    settle();
    expect(hp(), 'the second tick on a staggered dragon is a riposte').toBeCloseTo(300 - 25 / BOSS_HIDE, 1);
    frames(3000);
    settle();
    expect(hp(), 'the burn outlived its two ticks').toBeCloseTo(300 - 25 / BOSS_HIDE, 1);
    burns.stopAll();
  });

  it('zones and allies cannot reach it in the air; the systems\' lists leave it out', () => {
    bossCombat.airborne = true;
    act(() => applyZoneEffects([{ kind: 'burning', pos: { x: AT.x, y: AT.y, z: AT.z }, radius: 2.5 }],
      bossTargets([], bossCombat, GROUND_ONLY), GameMethods.damageMob));
    const ally = { id: 1, position: { x: AT.x + 2, y: AT.y, z: AT.z }, lastAllyAttack: 0 };
    expect(stepSquad([ally], bossTargets([], bossCombat, GROUND_ONLY), { x: AT.x, y: AT.y, z: AT.z }, 10, true).attacks).toEqual([]);
    settle();
    expect(hp()).toBe(300);
  });

  it('only the player\'s direct hit freezes the world; a burn tick, an ally\'s hit and a hazard\'s do not', () => {
    const frozen = () => useGameStore.getState().hitstopUntil > performance.now();
    act(() => { GameMethods.damageMob(BOSS_TARGET_ID, 10, 'physical', 'player'); });
    expect(frozen(), 'PRESENCE: the player\'s direct hit did not freeze the world').toBe(true);
    for (const source of ['player-dot', 'ally', 'hazard']) {
      useGameStore.setState({ hitstopUntil: 0, hitstopStart: 0 });
      act(() => { GameMethods.damageMob(BOSS_TARGET_ID, 10, 'fireball', source); });
      expect(frozen(), `a hit from ${source} froze the world`).toBe(false);
    }
    settle();
    expect(hp(), 'SETUP: the four hits did not all land').toBeCloseTo(300 - 40 / BOSS_HIDE, 1);
  });

  it('a burn stops when the fight is over: damageMob hands back nothing for a dragon that is not fighting', () => {
    expect(GameMethods.damageMob(BOSS_TARGET_ID, 5, 'fireball', 'player-dot')).toBe(bossCombat);
    bossCombat.active = false;
    expect(GameMethods.damageMob(BOSS_TARGET_ID, 5, 'fireball', 'player-dot')).toBeNull();
  });
});
