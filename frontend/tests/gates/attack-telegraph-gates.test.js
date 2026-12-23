import { describe, it, expect } from 'vitest';
import { attackPhase } from '../../src/game/attackTelegraph.js';

// SOTA M2 #4 (attack telegraphs): enemy strikes are deferred behind a readable windup. The pure machine
// lives in game/attackTelegraph.js (unit-tested in its own file); the AI worker is a CLASSIC Worker so it
// can't import it -- these gates pin the inlined worker mirror to the same contract + lock the windupUntil
// round-trip (SNS mobsData -> worker -> updates -> readback), the channel the render (slice 2) reads.
describe('attack-telegraph gates (M2 #4)', () => {
// A1.4: worker tick moved to AIWorkerSystem

  it('the pure machine itself is dodgeable (strike vs cancel on elapse)', () => {
    expect(attackPhase(1380, 1380, true).action).toBe('strike');
    expect(attackPhase(1380, 1380, false).action).toBe('cancel');
  });
});

