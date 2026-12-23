import { describe, it, expect } from 'vitest';
import { makeSoulbindState, decideSoulbind, SNARE_CHANNEL_SEC, SNARE_COOLDOWN_SEC, makeFuseState, decideFuse, FUSE_CHANNEL_SEC } from './soulbind';

// The key of the pair a fuse braids (hybrids.js fuseKey over the two allies' ids).
const PAIR = '3+4';
const base = { snareEdge: false, active: true, alive: true, now: 10, canSnare: true, targetId: null };

describe('S2-B3-M2: the snare-channel SM (CHANNEL-shaped)', () => {
  it('idle + snareEdge + a valid target + canSnare -> startChannel (locks targetId)', () => {
    const { sm, action } = decideSoulbind(makeSoulbindState(), { ...base, snareEdge: true, targetId: 7 });
    expect(action).toBe('startChannel');
    expect(sm.channeling).toBe(true);
    expect(sm.targetId).toBe(7);
  });
  it('idle + snareEdge but NO valid target -> none (aim is the gate)', () => {
    expect(decideSoulbind(makeSoulbindState(), { ...base, snareEdge: true }).action).toBe('none');
  });
  it('idle + snareEdge but !canSnare -> none (the bank gates)', () => {
    expect(decideSoulbind(makeSoulbindState(), { ...base, snareEdge: true, targetId: 7, canSnare: false }).action).toBe('none');
  });
  it('no press, input released or a dead player starts nothing', () => {
    const press = { ...base, snareEdge: true, targetId: 7 };
    for (const off of [{ snareEdge: false }, { active: false }, { alive: false }]) expect(decideSoulbind(makeSoulbindState(), { ...press, ...off }).action, JSON.stringify(off)).toBe('none');
  });
  it('channeling: target validity loss (null or DIFFERENT id) -> channelBreak, no cooldown penalty', () => {
    let s = decideSoulbind(makeSoulbindState(), { ...base, snareEdge: true, targetId: 7 }).sm;
    const broke = decideSoulbind(s, { ...base, now: 10.5, targetId: null });
    expect(broke.action).toBe('channelBreak');
    expect(broke.sm.channeling).toBe(false);
    expect(broke.sm.cooldownUntil).toBe(0); // broken channels cost nothing (design §2)
    s = decideSoulbind(makeSoulbindState(), { ...base, snareEdge: true, targetId: 7 }).sm;
    expect(decideSoulbind(s, { ...base, now: 10.5, targetId: 9 }).action).toBe('channelBreak');
  });
  it('channeling: menu-close / death -> cancel', () => {
    const s = decideSoulbind(makeSoulbindState(), { ...base, snareEdge: true, targetId: 7 }).sm;
    expect(decideSoulbind(s, { ...base, now: 10.5, targetId: 7, active: false }).action).toBe('cancel');
    expect(decideSoulbind(s, { ...base, now: 10.5, targetId: 7, alive: false }).action).toBe('cancel');
  });
  it('channeling: held to completion -> bind + cooldown armed', () => {
    const s = decideSoulbind(makeSoulbindState(), { ...base, snareEdge: true, targetId: 7 }).sm;
    const done = decideSoulbind(s, { ...base, now: 10 + SNARE_CHANNEL_SEC, targetId: 7 });
    expect(done.action).toBe('bind');
    expect(done.sm.channeling).toBe(false);
    expect(done.sm.cooldownUntil).toBeCloseTo(10 + SNARE_CHANNEL_SEC + SNARE_COOLDOWN_SEC);
  });
  it('cooldown blocks a fresh channel', () => {
    const s = { ...makeSoulbindState(), cooldownUntil: 20 };
    expect(decideSoulbind(s, { ...base, now: 19, snareEdge: true, targetId: 7 }).action).toBe('none');
  });
});

describe('S2-B3-M4: the bind action preserves targetId for the apply-site', () => {
  it('bind returns sm.targetId intact (only break/cancel null it)', () => {
    const s = decideSoulbind(makeSoulbindState(), { ...base, snareEdge: true, targetId: 7 }).sm;
    const done = decideSoulbind(s, { ...base, now: 10 + SNARE_CHANNEL_SEC, targetId: 7 });
    expect(done.action).toBe('bind');
    expect(done.sm.targetId).toBe(7); // Components reads ssm.targetId to captureMob the RIGHT entity
  });
});

describe('S2-B3-M6: the FUSE channel (the snare reducer twin)', () => {
  const fbase = { fuseEdge: false, active: true, alive: true, now: 10, canStart: false, pairKey: null };
  it('arms ONLY when canStart and a pair is near (a recipe for the pair, both within FUSE_RADIUS)', () => {
    expect(decideFuse(makeFuseState(), { ...fbase, fuseEdge: true }).action).toBe('none');
    expect(decideFuse(makeFuseState(), { ...fbase, fuseEdge: true, canStart: true, pairKey: PAIR }).action).toBe('startFuse');
  });
  it('pair scatters mid-channel -> break (free); held to completion -> fuse + cooldown', () => {
    let s = decideFuse(makeFuseState(), { ...fbase, fuseEdge: true, canStart: true, pairKey: PAIR }).sm;
    const broke = decideFuse(s, { ...fbase, now: 10.5, pairKey: null });
    expect(broke.action).toBe('fuseBreak');
    expect(broke.sm.cooldownUntil).toBe(0); // breaks are free
    s = decideFuse(makeFuseState(), { ...fbase, fuseEdge: true, canStart: true, pairKey: PAIR }).sm;
    const done = decideFuse(s, { ...fbase, now: 10 + FUSE_CHANNEL_SEC, pairKey: PAIR });
    expect(done.action).toBe('fuse');
    expect(done.sm.cooldownUntil).toBeCloseTo(10 + FUSE_CHANNEL_SEC + SNARE_COOLDOWN_SEC);
  });
  // The channel braids the pair it started on. The pair is re-picked by distance every frame, and allies move, so a third
  // one can come nearer than one of the two; the thread would then join another pair, which may have no recipe at all.
  it('the channel holds the pair it started on: another nearest pair breaks it, free, and it never completes on that one', () => {
    const s = decideFuse(makeFuseState(), { ...fbase, fuseEdge: true, canStart: true, pairKey: PAIR }).sm;
    expect(s.pairKey, 'the channel did not record the pair it started on').toBe(PAIR);
    for (const now of [10.5, 10 + FUSE_CHANNEL_SEC]) {
      const other = decideFuse(s, { ...fbase, now, pairKey: '3+9' });
      expect(other.action, `another pair at ${now} did not break the channel`).toBe('fuseBreak');
      expect(other.sm.channeling).toBe(false);
      expect(other.sm.cooldownUntil, 'a broken fuse charged its cooldown').toBe(0);
    }
    expect(decideFuse(s, { ...fbase, now: 10 + FUSE_CHANNEL_SEC, pairKey: PAIR }).action, 'the same pair held to the end did not fuse').toBe('fuse');
  });
  it('no press, input released, a dead player or a running cooldown starts nothing', () => {
    const press = { ...fbase, fuseEdge: true, canStart: true, pairKey: PAIR };
    for (const off of [{ fuseEdge: false }, { active: false }, { alive: false }]) expect(decideFuse(makeFuseState(), { ...press, ...off }).action, JSON.stringify(off)).toBe('none');
    expect(decideFuse({ ...makeFuseState(), cooldownUntil: 20 }, { ...press, now: 19 }).action).toBe('none');
  });
  it('death/menu cancels', () => {
    const s = decideFuse(makeFuseState(), { ...fbase, fuseEdge: true, canStart: true, pairKey: PAIR }).sm;
    expect(decideFuse(s, { ...fbase, now: 10.5, pairKey: PAIR, alive: false }).action).toBe('cancel');
  });
});
