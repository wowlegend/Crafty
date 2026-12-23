import { describe, it, expect } from 'vitest';
import * as verbRouter from '../../src/input/verbRouter.js';

describe('verb-router seam gates (#72)', () => {
  it('the router LOADS in a bare node environment — purity proved by construction, not by grep', () => {
    // If verbRouter ever imports react/three/rapier or the store, this file fails at IMPORT time, above.
    // Reaching this line is itself the assertion; the exports below make the denominator explicit.
    const exported = Object.keys(verbRouter);
    expect(exported.length).toBeGreaterThan(0); // R3a — an empty module would make every check vacuous
    expect(typeof verbRouter.routeMouseVerb).toBe('function');
  });

  it('the router is a pure function of its inputs — same args, same verb, no hidden state', () => {
    // Cheap, and it is the property the seam exists for: a router that consulted module state would make
    // the worker/touch reuse the seam promises impossible.
    // Signature read from the source, not assumed: routeMouseVerb(button, ctx). The first draft of this
    // case invented a single-object signature and threw on destructuring `ctx` — which is the failure
    // this whole conversion is about. A source-grep gate cannot make that mistake, and cannot catch it
    // either; an executing one does both.
    const ctx = { held: false, meleeHit: false, aimedMobDist: 99, terrainDist: 3, chestTargeted: false, chestHasItems: false };
    expect(verbRouter.routeMouseVerb(0, ctx)).toBe(verbRouter.routeMouseVerb(0, ctx));
    // and the seam's load-bearing branch, which a text scan could never reach: a LOADED chest is not
    // terrain, so left-click must interact rather than mine (mine() deletes the chest and its contents).
    expect(verbRouter.routeMouseVerb(0, { ...ctx, chestTargeted: true, chestHasItems: true })).toBe('interact');
    expect(verbRouter.routeMouseVerb(0, { ...ctx, chestTargeted: true, chestHasItems: false })).not.toBe('interact');
  });
});
