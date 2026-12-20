import { describe, it, expect, afterEach, vi } from 'vitest';
import { sourceTexts } from './_srcWalk.js';
import { worldDelta, realDelta, tickWorldClock, isWorldFrozen, worldNow } from '../../src/game/worldClock.js';
import { carriersOf } from './_srcWalk.js';
import { useGameStore } from '../../src/store/useGameStore';

/**
 * THE FREEZE REACHES EVERY WORLD CONSUMER (QUEUE R2.6; plan 2026-09-22-crafty-sota-baseline-tranche Task 5).
 *
 * Hitstop froze the mobs, the AI clock and the boss because each was edited to read worldTimeScale — and
 * allies, projectiles, particles, zones, orbs and loot kept moving through it. Opt-in per consumer is the
 * defect shape: the next world system written would not opt in either. So this is a CENSUS over every
 * useFrame in src/: a callback that takes the frame delta must route it through worldDelta (it freezes) or
 * realDelta (it runs on real time, and says so at its own call site). A raw use anywhere in the body is red.
 *
 * Mutation-Proof: via scripts/dev/mutate.sh, each observed RED:
 *   D1 a world site reads its raw delta again (LootSystem)   D2 plausible-wrong: worldDelta inverted (frozen = moving)
 *   D3 plausible-wrong: worldDelta ignores the freeze        D4 the census's arrow-head pattern misses a site
 *   D5 plausible-wrong: an ally system routed through realDelta   D6 a routed site reads the raw delta once more
 *   (review #3:) T1 the ticker unmounted from GameScene   T2 plausible-wrong: worldDelta recomputes per call again
 *   R2 plausible-wrong: the physics debris back on worldDelta (its lifetime frozen while Rapier keeps it falling)
 *   N3 the hub-NPC routine reads its raw delta (it walked through every freeze at a per-FRAME pace)
 *   (R2.7:) C1 plausible-wrong: the whole tick counted as frozen (not the overlap)   C2 the freeze ignored
 *   C3 the worker sent the wall clock again   C4 MobModel's telegraph reads the wall clock again
 *   C5 the dragon's timers on the wall clock again (R5.4)
 *   (review #5:) C6 the store stops banking finished bursts (a between-frames burst is lost again — R6.6)
 *   C7 plausible-wrong: the clock ignores the banked total
 *
 * BLIND SPOT: the census proves each site DECIDED, not that it decided right — a world system routed through
 * realDelta passes. The world/real split is listed in the plan task and is the review surface. Callbacks passed
 * by reference (useFrame(tick)) and consumers animated by ABSOLUTE time (state.clock, performance.now()) are
 * not delta readers and are invisible here; the latter still move through a freeze (R2.7).
 */

// The useFrame callbacks that take a delta: `useFrame((state, delta) =>` in any spelling.
const HEAD = /useFrame\(\s*\(\s*[A-Za-z_$][\w$]*\s*,\s*([A-Za-z_$][\w$]*)\s*\)\s*=>/g;

/** From the `(` after useFrame to its matching `)`, skipping strings and template literals. */
function callBody(src, open) {
  let depth = 0;
  const tpl = []; // brace depth at which each open template literal's ${ } began
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'") {
      for (i++; i < src.length && src[i] !== c; i++) if (src[i] === '\\') i++;
      continue;
    }
    if (c === '`' || (c === '}' && tpl.length && tpl[tpl.length - 1] === depth)) {
      if (c === '}') tpl.pop();
      for (i++; i < src.length && src[i] !== '`'; i++) {
        if (src[i] === '\\') i++;
        else if (src[i] === '$' && src[i + 1] === '{') { tpl.push(depth); i++; break; }
      }
      continue;
    }
    if (c === '(' || c === '{' || c === '[') depth++;
    else if (c === ')' || c === '}' || c === ']') {
      depth--;
      if (depth === 0) return src.slice(open, i + 1);
    }
  }
  throw new Error('unbalanced useFrame call');
}

function census() {
  const sites = [];
  for (const { file, code } of sourceTexts()) {
    for (const m of code.matchAll(HEAD)) {
      const name = m[1];
      const body = callBody(code, m.index + 'useFrame'.length);
      const uses = body.match(new RegExp(`(?<![\\w$.])${name.replace('$', '\\$')}(?![\\w$])`, 'g')) || [];
      const routed = new RegExp(`\\b(worldDelta|realDelta)\\(\\s*${name}\\s*\\)`).exec(body);
      sites.push({ file, name, uses: uses.length, via: routed ? routed[1] : null });
    }
  }
  return sites;
}

describe('R2.6 census — every useFrame that takes a delta decided: frozen world, or real time on purpose', () => {
  const sites = census();

  it('finds the sites (a census over nothing is not a pass)', () => {
    // 15 when written: 12 world consumers, 3 real-time; 11 and 4 since review #3 moved the physics debris to real time
    // (their Rapier step is not paused — R4.2). The count is a presence control, not a pin.
    expect(sites.length, 'the arrow-head pattern stopped matching useFrame callbacks').toBeGreaterThanOrEqual(15);
    console.log(`[world-delta-census] ${sites.length} delta-taking useFrame sites: `
      + `${sites.filter((s) => s.via === 'worldDelta').length} world, ${sites.filter((s) => s.via === 'realDelta').length} real`);
  });

  it('each routes its delta through worldDelta or realDelta, and never reads it raw', () => {
    const bad = sites.filter((s) => !s.via || s.uses !== 2)
      .map((s) => `${s.file}: '${s.name}' ${s.via ? `used raw (${s.uses - 2} extra read(s))` : 'never routed'}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('the world consumers the review named are on the FROZEN side', () => {
    const world = new Set(sites.filter((s) => s.via === 'worldDelta').map((s) => s.file));
    for (const f of [
      'EnhancedMagicSystem.jsx', 'render/MobModel.jsx', 'render/BossEntity.jsx',
      'world/SquadAISystem.jsx', 'world/ElementZoneSystem.jsx', 'world/HurlSystem.jsx', 'world/SnareTetherSystem.jsx',
      'systems/XPOrbSystem.jsx', 'systems/LootSystem.jsx', 'systems/EnemyProjectileSystem.jsx', 'systems/AIWorkerSystem.jsx',
    ]) expect(world.has(f), `${f} runs through a freeze`).toBe(true);
    // ...and the REAL-time side is exactly the five with a reason at their call site: the player controller (it
    // freezes its own motion), the sky's mood lerp, the weather, the physics debris — Rapier bodies whose
    // step is not paused, so freezing their lifetime alone left them tumbling AND living longer (R4.2) — and the
    // title screen's creature parade, which runs where no world is running to freeze.
    expect(sites.filter((s) => s.via === 'realDelta').map((s) => s.file).sort()).toEqual(
      ['Components.jsx', 'render/Atmosphere.jsx', 'render/CreatureParade.jsx', 'render/WeatherSystem.jsx', 'world/BlockParticleSystem.jsx'],
    );
    // AIWorkerSystem carries TWO frame loops: the mob bridge and the hub-NPC routine (review #3, R4.6), both frozen.
    expect(sites.filter((s) => s.file === 'systems/AIWorkerSystem.jsx' && s.via === 'worldDelta').length).toBe(2);
  });
});

describe('worldDelta — through the real store', () => {
  afterEach(() => useGameStore.setState({ hitstopUntil: 0 }));

  afterEach(() => tickWorldClock());

  it('is 0 inside a freeze and the frame\'s delta outside it, as of the frame\'s tick', () => {
    useGameStore.setState({ hitstopUntil: performance.now() + 60000 });
    tickWorldClock();
    expect(worldDelta(0.016)).toBe(0);
    expect(isWorldFrozen()).toBe(true);
    useGameStore.setState({ hitstopUntil: performance.now() - 1 });
    tickWorldClock();
    expect(worldDelta(0.016)).toBe(0.016);
    expect(isWorldFrozen()).toBe(false);
    useGameStore.setState({ hitstopUntil: 0 });
    tickWorldClock();
    expect(worldDelta(0.033)).toBe(0.033);
  });

  it('ONE answer per frame: a freeze that begins mid-frame waits for the next tick (review #3, R4.10)', () => {
    tickWorldClock();
    useGameStore.setState({ hitstopUntil: performance.now() + 60000 });
    expect(worldDelta(0.016), 'a consumer later in the same frame saw a different world than an earlier one').toBe(0.016);
    tickWorldClock();
    expect(worldDelta(0.016)).toBe(0);
  });

  it('the ticker runs every frame, before the consumers, and GameScene mounts it (weak, structural)', () => {
    expect(carriersOf(/useFrame\(\(\) => tickWorldClock\(\), WORLD_CLOCK_PRIORITY\)/)).toEqual(['systems/WorldClockTicker.jsx']);
    expect(carriersOf(/const WORLD_CLOCK_PRIORITY = -9999;/)).toEqual(['systems/WorldClockTicker.jsx']);
    expect(carriersOf(/<WorldClockTicker \/>/)).toEqual(['GameScene.jsx']);
  });

  it('realDelta is the delta, freeze or not — the name is the decision', () => {
    useGameStore.setState({ hitstopUntil: performance.now() + 60000 });
    expect(realDelta(0.016)).toBe(0.016);
  });
});

describe('worldNow — the WORLD clock does not advance through a freeze (QUEUE R2.7)', () => {
  // Far past any time an earlier test ticked with, so this block's ticks are the only ones that count.
  const T = 1e9;
  const freeze = (start, until) => useGameStore.setState({ hitstopStart: T + start, hitstopUntil: T + until });
  afterEach(() => useGameStore.setState({ hitstopStart: 0, hitstopUntil: 0 }));

  it('unfrozen, it keeps wall time; a 200 ms freeze leaves it exactly 200 ms behind, however the ticks fall', () => {
    freeze(0, 0);
    tickWorldClock(T + 0);
    const w0 = worldNow();
    tickWorldClock(T + 100);
    expect(worldNow() - w0, 'the world clock did not keep wall time while unfrozen').toBeCloseTo(100, 9);
    freeze(150, 350); // begins BETWEEN two ticks and ends between two others
    tickWorldClock(T + 200);
    tickWorldClock(T + 300);
    tickWorldClock(T + 400);
    tickWorldClock(T + 500);
    expect(worldNow() - w0, 'the frozen span was not subtracted exactly (only whole ticks, or none)').toBeCloseTo(300, 9);
  });

  it('a burst that EXTENDS mid-freeze subtracts its whole span', () => {
    freeze(1000, 1100);
    tickWorldClock(T + 1000);
    const w0 = worldNow();
    tickWorldClock(T + 1050);
    freeze(1000, 1180); // a second hit stacks the burst (hitstopStart is the burst's start)
    tickWorldClock(T + 1200);
    expect(worldNow() - w0).toBeCloseTo(20, 9);
  });

  it('a burst that ENDS and another that STARTS between two frames: both are subtracted (review #5, R6.6)', () => {
    // Through the REAL writer, triggerHitstop, with the wall clock pinned: A freezes 90..100, a frame at 95, B
    // freezes 105..125, the next frame at 111. Frozen so far: 10 (all of A) + 6 (B) = 16, so the world reads 95.
    // Summing per-tick overlaps with only the burst in force lost A's tail (5 ms) and read 100.
    const spy = vi.spyOn(performance, 'now');
    try {
      useGameStore.setState({ hitstopStart: 0, hitstopUntil: 0, hitstopFrozenTotal: 0 });
      spy.mockReturnValue(T + 90); useGameStore.getState().triggerHitstop(10);
      tickWorldClock(T + 95);
      expect(worldNow()).toBeCloseTo(T + 90, 9);
      spy.mockReturnValue(T + 105); useGameStore.getState().triggerHitstop(20);
      tickWorldClock(T + 111);
      expect(worldNow(), 'the first burst\'s tail was lost between frames').toBeCloseTo(T + 95, 9);
    } finally {
      spy.mockRestore();
      useGameStore.setState({ hitstopStart: 0, hitstopUntil: 0, hitstopFrozenTotal: 0 });
    }
  });

  it('the worker, the telegraph and the dragon read it (weak, structural)', () => {
    // + the storm lightning (2026-09-26): a hitstop holds a flash and a thunder in flight like the rest of the world.
    // + the squad creatures' skills: a stun's end and a burn's ticks hold through a hitstop like the mob they land on.
    // + the health regeneration (W3-A V2): calm is counted and health credited in world time, so a hold heals nothing.
    // + the shrine hold's bar (W3-B R2): its fill is the hold's world time, so a hitstop holds the bar with the hold.
    // + the dragon's body (2026-12-20): its edge light brightens while the fight's record says it is downed, in world time.
    expect(carriersOf(/const now = worldNow\(\);/).sort()).toEqual(['GameSystems.jsx', 'creatures/creatureSkillRunner.js', 'night/shrineHoldViews.jsx', 'render/BossEntity.jsx', 'render/DragonBody.jsx', 'render/LightningDriver.jsx', 'systems/AIWorkerSystem.jsx']);
    // + the rigged bodies' combat clips (V3): the windup clip scrubs on the same world clock as the telegraph.
    expect(carriersOf(/entity\.windupUntil && wnow < entity\.windupUntil/).sort()).toEqual(['render/MobModel.jsx', 'render/characterInstance.js']);
    expect(carriersOf(/performance\.now\(\) < entity\.windupUntil/), 'a wall-clock windup read is back').toEqual([]);
    expect(carriersOf(/telegraphUntil: worldNow\(\) \+ LAVA_WINDUP_MS/)).toEqual(['render/BossEntity.jsx']);
  });
});
