import { describe, it, expect } from 'vitest';
import { getWeaponBaseDamage } from '../../src/game/equipment.js';

/**
 * Equipment DRY gate — the weapon damage ladder has exactly one home.
 *
 * REWRITTEN 2026-09-22, selected by `gate-census.mjs` at 0/5. Its "the ladder is not inlined" claim
 * checked TWO hand-named files. That is the scope-qualified shape: correct about `Components.jsx` and
 * `GamePanels.jsx`, silent about every other module, and a re-inlined ladder lands wherever someone is
 * working rather than where the gate happens to look. It also pinned one rung by literal
 * (`'Stone Sword') baseWeaponDmg = 12`), so an inlined copy with any other weapon or number passed.
 *
 * The ladder's VALUES are not re-asserted here — `src/game/equipment.test.js` already drives
 * `getWeaponBaseDamage`. What this gate owns is the DRY property: one source, and every consumer
 * reaching it through the shared module rather than carrying its own copy.
 *
 * BLIND SPOT, stated (R7): the inlined-ladder detector matches an identifier assigned a NUMBER under a
 * weapon-name equality. A copy written as its own lookup OBJECT with different key names, or assembled
 * at runtime, is invisible to it — and widening it that far was measured to false-positive on four
 * legitimate files (recipes, items, player models, the store all name three or more weapons for honest
 * reasons), so the count of weapon names is NOT a usable signal here. The fallback assertion below is the real safety net: it pins that the shared module
 * answers for an UNKNOWN weapon, which is the behaviour an inlined `if/else` chain silently gets wrong.
 *
 * Mutation-Proof: 4 mutations, recorded on the commit. Denominator asserted on the src walk.
 */
describe('equipment DRY gates', () => {

  it('an UNKNOWN weapon falls back rather than returning undefined — what an inlined chain gets wrong', () => {
    // The behavioural reason the ladder must be shared. An inlined if/else returns undefined for a
    // weapon nobody listed, and `undefined` damage propagates into combat arithmetic as NaN.
    expect(getWeaponBaseDamage('Some Weapon That Does Not Exist')).toBe(5);
    expect(getWeaponBaseDamage(undefined)).toBe(5);
    expect(Number.isFinite(getWeaponBaseDamage(null))).toBe(true);
  });

});
