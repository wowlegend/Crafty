import { describe, expect, it } from 'vitest';
import { makeWorldNoise } from '../../world/worldNoise.js';
import { landBeforeMissions } from '../../world/heightAt.js';
import { missionSites, toWorld } from '../sites.ts';
import { WORDS } from './words.ts';
import { MOB_TYPES } from '../../game/mobTypes.ts';
import { wornPower } from '../../game/relics.ts';
import { BEAM, overRock, riftSite } from './site.ts';
import { BOONS, BOON_IDS, boonNumber, isGold, offerThree, type Boons } from './boons.ts';
import { FRESH, isBossWave, nextPrize, payOf, sanitize, step, strengthOf, waveOf } from './rules.ts';
import { powersOf } from './powers.ts';
import { makeRift } from './run.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { wall } from './rock.ts';

describe('where the Rift hangs', () => {
  it('stands its beam on dry land, clear of every other place, in any world', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { noise2D } = makeWorldNoise(seed), landAt = landBeforeMissions(noise2D), site = riftSite(noise2D, landAt);
      const foot = toWorld(site, BEAM.x, BEAM.z);
      const wet = landAt(foot.x, foot.z) < 34;
      const near = Object.values(missionSites(noise2D, landAt) as Record<string, { x: number; z: number }>).map((o) => Math.hypot(o.x - foot.x, o.z - foot.z));
      expect({ seed, wet, near: Math.min(...near) > 40 }).toEqual({ seed, wet: false, near: true });
    }
  });
  it('walls its edge while a run is on, over rock all the way, and leaves the way to the beam open', () => {
    const pts = wall();
    for (const p of pts.slice(1, -1)) expect(overRock(p.x, p.z)).toBe(true);
    expect(Math.abs(pts[0].x - pts.at(-1)!.x)).toBeGreaterThan(3);
  });
});

describe('a run', () => {
  it('goes wave by wave, keeps the best, and a run in a save or from a friend is made whole', () => {
    let s = step(FRESH, 'begin', 7);
    expect(s.run).toEqual({ id: 7, wave: 1, phase: 'fight' });
    expect(step(s, 'next', 1)).toBe(s);
    s = step(s, 'clear', 1);
    expect([s.best, s.run?.phase]).toEqual([1, 'rest']);
    s = step(s, 'next', 1);
    expect(s.run).toEqual({ id: 7, wave: 2, phase: 'fight' });
    s = step(s, 'end');
    expect([s.run, s.best, s.seen]).toEqual([null, 1, true]);
    expect(sanitize({ best: -4, run: { id: 'x', wave: 3 } })).toEqual(FRESH);
    expect(sanitize({ best: 9 }).seen).toBe(true);
  });
  it('sends only monsters there are, a giant every fifth wave, and always harder', () => {
    for (let w = 1; w <= 40; w++) {
      const { foes, boss } = waveOf(w);
      expect(foes.every((f) => MOB_TYPES[f.type])).toBe(true);
      expect([boss, foes.some((f) => f.boss)]).toEqual([isBossWave(w), isBossWave(w)]);
      expect(strengthOf(w + 1).health).toBeGreaterThan(strengthOf(w).health);
      expect(waveOf(w, 3).foes.length).toBeGreaterThan(foes.length);
    }
    expect(payOf(5, false).crate).toBe(true);
    expect([nextPrize(0), nextPrize(15), nextPrize(99)]).toEqual([[15, 'legendary'], [25, 'mythic'], null]);
  });
});

describe('one run after another', () => {
  it('starts the second at its own first wave after a fall in the middle of a fight', () => {
    const site = { x: 0, z: 0, floor: 98, turn: 0 };
    const mobs: { id: number; mission: string; health: number }[] = [];
    let t = 1000, id = 0;
    useGameStore.setState({
      missions: {}, isAlive: true, missionHere: 'rift', playerPosition: { x: 0, y: 99.8, z: 8 },
      spawnMob: () => { const e = { id: ++id, mission: 'rift', health: 50, position: { x: 0, y: 98.5, z: 0 } }; mobs.push(e); return e; },
    } as never);
    const run = makeRift({ getState: useGameStore.getState, setState: useGameStore.setState, sites: () => ({ rift: site }), mobs: () => mobs, remove: (e: never) => mobs.splice(mobs.indexOf(e), 1), now: () => t } as never);
    const pass = (ms: number) => { for (let k = 0; k < ms; k += 250) { t += 250; run.tick(); } };
    for (let n = 0; n < 2; n++) {
      run.use();
      pass(6000);
      expect([run.record().run?.wave, run.record().run?.phase, mobs.length > 0]).toEqual([1, 'fight', true]);
      run.ask('end');
      pass(1000);
      expect(mobs.length).toBe(0);
    }
  });
});

describe('the powers', () => {
  it('offers three different ones, never one that is full, and a golden one as soon as its two are held', () => {
    let b: Boons = {};
    for (let i = 0; i < 40; i++) {
      const three = offerThree(b);
      if (!three.length) break;
      expect(new Set(three).size).toBe(three.length);
      for (const id of three) expect(b[id] ?? 0).toBeLessThan(BOONS[id].max);
      b = { ...b, [three[0]]: (b[three[0]] ?? 0) + 1 };
    }
    expect(offerThree({ storm: 1, winter: 1 })[1]).toBe('blizzard');
    expect(offerThree({ storm: 1 }).some(isGold)).toBe(false);
  });
  it('adds to the relic worn', () => {
    const worn = { equipment: { relic: 'Storm Anklet' } };
    expect(wornPower({ ...worn, riftPowers: powersOf({ storm: 2 }) }, 'storm')).toBe(wornPower(worn, 'storm') + 6);
  });
  it('has words for every one, in every language, with its number in them', () => {
    for (const table of Object.values(WORDS)) for (const id of BOON_IDS) {
      expect(table[`rift.boon.${id}`]).toBeTruthy();
      if (!isGold(id)) expect(table[`rift.boon.${id}.text`]).toContain('{n}');
      expect(boonNumber(id, 1)).toBeGreaterThan(0);
    }
  });
});
