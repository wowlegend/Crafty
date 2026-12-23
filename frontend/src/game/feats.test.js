import { describe, it, expect } from 'vitest';
import { FEATS, VERBS, verbsOr, withVerb, progressOf } from './feats.ts';

describe('feats', () => {
  it('every feat counts a reported verb or a named stat, and has a target of at least 1', () => {
    for (const f of FEATS) {
      expect(f.verb ? VERBS.includes(f.verb) : typeof f.stat === 'string', f.id).toBe(true);
      expect(f.target, f.id).toBeGreaterThanOrEqual(1);
      expect(f.kind).toBe('feat');
    }
    expect(new Set(FEATS.map((f) => f.id)).size).toBe(FEATS.length);
  });

  it('each verb the frame loop reports has a feat, so no use goes uncounted', () => {
    expect(VERBS.filter((v) => !FEATS.some((f) => f.verb === v))).toEqual([]);
  });

  it('withVerb counts one use of a known verb and keeps the other stats', () => {
    const s = withVerb(withVerb({ kills: 4 }, 'dodge'), 'dodge');
    expect(s.verbs.dodge).toBe(2);
    expect(s.verbs.grab).toBe(0);
    expect(s.kills).toBe(4);
    expect(withVerb({ kills: 4 }, 'teleport')).toEqual({ kills: 4 });
  });

  it('a tampered or older save reads every verb as 0, never NaN', () => {
    for (const bad of [undefined, null, 5, [], { dodge: 'x' }, { dodge: NaN }]) {
      const v = verbsOr(bad);
      for (const verb of VERBS) expect(v[verb], `${JSON.stringify(bad)} ${verb}`).toBe(0);
    }
    expect(verbsOr({ dodge: 3 }).dodge).toBe(3);
  });

  it('progressOf reads a feat from its verb and a milestone from its stat', () => {
    const stats = { kills: 7, verbs: { dodge: 9 }, sieges: 1 };
    expect(progressOf(stats, { verb: 'dodge' })).toBe(9);
    expect(progressOf(stats, { stat: 'kills' })).toBe(7);
    expect(progressOf(stats, { stat: 'sieges' })).toBe(1);
    expect(progressOf({}, { verb: 'grab' })).toBe(0);
  });
});
