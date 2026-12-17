// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { create } from 'zustand';
import { kindleBeat, runKindle, kindleSites, KINDLE_HUSKS, KINDLE_HUSK_M, KINDLE_SWELL_MS, EMBER_SLEEPS_NOTICE } from './kindle.js';
import { EMBER_MAX } from '../game/ember.js';
import { LEND_NOTICE } from './hearthLend.js';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';
import { on, EVENTS } from '../game/eventBus.js';
import { canUnlockTalent, respecTalents } from '../game/talentTree.js';
import { LEGACY_ONBOARDED_KEY } from '../game/prologueFlags.js';

function store(init = {}) {
  const placed = [];
  const s = create((set, get) => ({
    hearthLit: false, hearthFlame: 1, talentPoints: 0, unlockedTalents: {}, ember: 0, beastFormActive: false,
    notices: [], bloom: null,
    addNotification: (m) => set({ notices: [...get().notices, m] }),
    triggerBloomSpike: (ms) => set({ bloom: ms }),
    spendTalentPoint: (id) => set((st) => (canUnlockTalent(id, st.unlockedTalents, st.talentPoints)
      ? { talentPoints: st.talentPoints - 1, unlockedTalents: { ...st.unlockedTalents, [id]: (st.unlockedTalents[id] || 0) + 1 } } : {})),
    spawnMob: (x, z, type, y, opts) => { placed.push({ x, z, type, opts }); return placed.length; },
    ...init,
  }));
  return { s, placed };
}

afterEach(() => { localStorage.clear(); });

describe('the kindle (W3-A D2)', () => {
  it('runs its steps in order, each once', () => {
    expect(kindleBeat.map(([name]) => name)).toEqual(['notice', 'lit', 'swell', 'voice', 'gift', 'lend', 'husks', 'onboarded']);
  });

  it('lights a cold Hearth: lit, the swell, the voice, the roar as a refundable gift, two husks, the profile onboarded', () => {
    const { s, placed } = store();
    const voice = vi.fn();
    const off = on(EVENTS.kindle, voice);
    expect(runKindle({ store: s, forward: { x: 0, z: -1 } })).toBe(true);
    off();
    const st = s.getState();
    expect(st.hearthLit).toBe(true);
    expect(st.hearthFlame).toBe(1);
    expect(st.notices).toEqual(['notice.kindled', LEND_NOTICE]);
    expect(st.ember, 'the husks on the ridge are not met with the fire for the roar').toBe(EMBER_MAX);
    expect(st.bloom).toBe(KINDLE_SWELL_MS);
    expect(voice).toHaveBeenCalledTimes(1);
    expect(st.unlockedTalents.wildheart_roar).toBe(1);
    expect(st.talentPoints).toBe(0);
    expect(respecTalents(st.unlockedTalents, st.talentPoints).talentPoints, 'a respec refunds the gift as a real point').toBe(1);
    expect(placed.map((p) => p.type)).toEqual([...KINDLE_HUSKS]);
    expect(placed.every((p) => p.opts.source === 'kindle' && p.opts.group === 'kindle#1')).toBe(true);
    expect(localStorage.getItem(LEGACY_ONBOARDED_KEY)).toBe('1');
  });

  it('the lent fire: the first form that ends says once how the bar fills again', () => {
    const { s } = store();
    runKindle({ store: s, forward: { x: 0, z: -1 } });
    const lines = () => s.getState().notices.filter((n) => n === EMBER_SLEEPS_NOTICE).length;
    s.setState({ ember: 40 });
    expect(lines(), 'the line came before any form').toBe(0);
    s.setState({ beastFormActive: true });
    expect(lines(), 'the line came as the form began').toBe(0);
    s.setState({ beastFormActive: false });
    expect(lines()).toBe(1);
    s.setState({ beastFormActive: true });
    s.setState({ beastFormActive: false });
    expect(lines(), 'the line came again on a later form').toBe(1);
  });

  it('kindles once: a Hearth already lit is left alone', () => {
    const { s, placed } = store();
    runKindle({ store: s, forward: { x: 0, z: -1 } });
    expect(runKindle({ store: s, forward: { x: 0, z: -1 } })).toBe(false);
    expect(placed.length).toBe(2);
    expect(s.getState().unlockedTalents.wildheart_roar).toBe(1);
  });

  it('a player who already holds the roar keeps the gifted point', () => {
    const { s } = store({ unlockedTalents: { wildheart_roar: 1 } });
    runKindle({ store: s, forward: { x: 0, z: -1 } });
    expect(s.getState().talentPoints).toBe(1);
  });

  it('one failing step strands none after it', () => {
    const { s } = store({ triggerBloomSpike: () => { throw new Error('no bloom'); } });
    runKindle({ store: s, forward: { x: 0, z: -1 } });
    expect(s.getState().unlockedTalents.wildheart_roar).toBe(1);
  });

  it('the husks are tried ahead of the player first, KINDLE_HUSK_M from the brazier, never behind first', () => {
    const sites = kindleSites({ x: 1, z: 0 });
    expect(sites.length).toBe(8);
    for (const [x, z] of sites) expect(Math.hypot(x - HEARTH_BRAZIER.x, z - HEARTH_BRAZIER.z)).toBeCloseTo(KINDLE_HUSK_M, 6);
    expect(sites[0][0]).toBeCloseTo(HEARTH_BRAZIER.x + KINDLE_HUSK_M, 6);
    expect(sites[0][1]).toBeCloseTo(HEARTH_BRAZIER.z, 6);
    expect(sites[7][0]).toBeCloseTo(HEARTH_BRAZIER.x - KINDLE_HUSK_M, 6);
  });

  it('a site the door refuses is passed over for the next', () => {
    let calls = 0;
    const { s } = store({ spawnMob: () => (++calls <= 2 ? null : calls) });
    runKindle({ store: s, forward: { x: 0, z: -1 } });
    expect(calls).toBe(4);
  });
});
