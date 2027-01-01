import { describe, expect, it } from 'vitest';
import { middle } from '../../scripts/ci/lately.mjs';

describe('the first visits on main', () => {
  it('one slow Mac is no slow game, and a slow game is told once most runs say so', () => {
    const slow = { film: 1.7, stop: 1.3 }, fine = { film: 0.6, stop: 0.9 };
    expect(middle([slow, fine, fine, slow, fine, slow, slow])).toEqual({ of: 5, share: fine });
    expect(middle([slow, slow, fine, slow, fine]).share).toEqual(slow);
    expect(middle([slow, slow])).toEqual({ of: 2, share: null });
    // Something looked at since yesterday only is held against the runs that looked.
    expect(middle([{ ...fine, sound: 0.4 }, fine, fine]).share).toEqual({ ...fine, sound: 0.4 });
  });
});
