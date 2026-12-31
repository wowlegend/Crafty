// A beast form's blow, and the player's own body beside it.
import { describe, it, expect } from 'vitest';
import { BASE_CAPSULE, BEAST_FORMS, restoreBaseCollider, setColliderToForm, formDamageMult, formMeleeCooldownMult, formLocomotion, resolveFormMelee } from './beasts.js';

// Mocks for the Rapier surface the helpers touch (no live Rapier world needed).
function mockRapier() {
  return { Capsule: class { constructor(halfHeight, radius) { this.halfHeight = halfHeight; this.radius = radius; } } };
}
function mockCollider() {
  const shapes = [];
  return { shapes, setShape: (s) => shapes.push(s) };
}

describe('setColliderToForm (the swap logic)', () => {
  it('setShapes a Capsule with the form dims (in-place)', () => {
    const c = mockCollider();
    const ok = setColliderToForm(c, mockRapier(), BEAST_FORMS.ice);
    expect(ok).toBe(true);
    expect(c.shapes).toHaveLength(1);
    expect(c.shapes[0].halfHeight).toBe(BEAST_FORMS.ice.halfHeight);
    expect(c.shapes[0].radius).toBe(BEAST_FORMS.ice.radius);
  });

  it('gives the hero their own body back, which shoves nothing aside as the bull\'s does', () => {
    const c = mockCollider(), shoves = [];
    restoreBaseCollider(c, mockRapier(), { setApplyImpulsesToDynamicBodies: (on) => shoves.push(on) });
    expect([c.shapes[0], shoves]).toMatchObject([BASE_CAPSULE, [false]]);
  });
});

describe('per-form combat + locomotion multipliers (derive-never-bake)', () => {
  it('human/unknown element = the IDENTITY (no-op): mults are 1 (human read path stays byte-identical)', () => {
    expect(formDamageMult(null)).toBe(1);
    expect(formMeleeCooldownMult(null)).toBe(1);
    expect(formLocomotion(null)).toEqual({ moveMult: 1, gravityMult: 1, jumpMult: 1 });
    expect(formDamageMult('mythic')).toBe(1);
    expect(formLocomotion('mythic')).toEqual({ moveMult: 1, gravityMult: 1, jumpMult: 1 });
  });
});

describe('melee re-skin WIRING', () => {
  it('resolveFormMelee applies the form damage mult AND sparks the form element (the load-bearing wiring)', () => {
    expect(resolveFormMelee(100, 'ice')).toEqual({ dealt: Math.round(100 * BEAST_FORMS.ice.damageMult), sparkType: 'iceball' });
    expect(resolveFormMelee(100, 'fire')).toEqual({ dealt: Math.round(100 * BEAST_FORMS.fire.damageMult), sparkType: 'fireball' });
    expect(resolveFormMelee(100, 'lightning').sparkType).toBe('lightning');
    expect(resolveFormMelee(100, 'arcane').sparkType).toBe('arcane');
  });
});
