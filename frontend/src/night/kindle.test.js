// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { create } from 'zustand';
import { kindleBeat, runKindle, KINDLE_SWELL_MS, EMBER_SLEEPS_NOTICE } from './kindle.js';
import { EMBER_MAX } from '../game/ember.js';
import { LEND_NOTICE } from './hearthLend.js';
import { on, EVENTS } from '../game/eventBus.js';
import { canUnlockTalent, respecTalents } from '../game/talentTree.js';
import { LEGACY_ONBOARDED_KEY } from '../game/prologueFlags.ts';

function store(init = {}) {
  const s = create((set, get) => ({
    hearthLit: false, hearthFlame: 1, talentPoints: 0, unlockedTalents: {}, ember: 0, beastFormActive: false,
    notices: [], bloom: null,
    addNotification: (m) => set({ notices: [...get().notices, m] }),
    triggerBloomSpike: (ms) => set({ bloom: ms }),
    spendTalentPoint: (id) => set((st) => (canUnlockTalent(id, st.unlockedTalents, st.talentPoints)
      ? { talentPoints: st.talentPoints - 1, unlockedTalents: { ...st.unlockedTalents, [id]: (st.unlockedTalents[id] || 0) + 1 } } : {})),
    ...init,
  }));
  return { s };
}

afterEach(() => { localStorage.clear(); });

describe('the kindle (W3-A D2)', () => {
  it('runs its steps in order, each once', () => {
    expect(kindleBeat.map(([name]) => name)).toEqual(['notice', 'lit', 'swell', 'voice', 'gift', 'lend', 'onboarded']);
  });

  it('lights a cold Hearth: lit, the swell, the voice, the roar as a refundable gift, the profile onboarded', () => {
    const { s } = store();
    const voice = vi.fn();
    const off = on(EVENTS.kindle, voice);
    expect(runKindle({ store: s })).toBe(true);
    off();
    const st = s.getState();
    expect(st.hearthLit).toBe(true);
    expect(st.hearthFlame).toBe(1);
    expect(st.notices).toEqual(['notice.kindled', LEND_NOTICE]);
    expect(st.ember, 'the pack is not met with the fire for the roar').toBe(EMBER_MAX);
    expect(st.bloom).toBe(KINDLE_SWELL_MS);
    expect(voice).toHaveBeenCalledTimes(1);
    expect(st.unlockedTalents.wildheart_roar).toBe(1);
    expect(st.talentPoints).toBe(0);
    expect(respecTalents(st.unlockedTalents, st.talentPoints).talentPoints, 'a respec refunds the gift as a real point').toBe(1);
    expect(localStorage.getItem(LEGACY_ONBOARDED_KEY)).toBe('1');
  });

  it('the lent fire: the first form that ends says once how the bar fills again', () => {
    const { s } = store();
    runKindle({ store: s });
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
    const { s } = store();
    runKindle({ store: s });
    expect(runKindle({ store: s })).toBe(false);
    expect(s.getState().unlockedTalents.wildheart_roar).toBe(1);
  });

  it('a player who already holds the roar keeps the gifted point', () => {
    const { s } = store({ unlockedTalents: { wildheart_roar: 1 } });
    runKindle({ store: s });
    expect(s.getState().talentPoints).toBe(1);
  });

  it('one failing step strands none after it', () => {
    const { s } = store({ triggerBloomSpike: () => { throw new Error('no bloom'); } });
    runKindle({ store: s });
    expect(s.getState().unlockedTalents.wildheart_roar).toBe(1);
  });
});
