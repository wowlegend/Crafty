// beasts.ts: the four beast forms. Each is a body of its own shape (the comet small and quick, the bull short and broad, the hawk tall and
// thin, the golem tall and broad) and its own fight and walk, all read where they are used: the player's own numbers never change. A form
// does not change a blow's reach or arc.
import type RAPIER from '@dimforge/rapier3d-compat';
import type { DamageKind } from '../GameMethods.ts';
import type { Element } from '../store/gameState.ts';

export interface CapsuleSize { readonly halfHeight: number; readonly radius: number }
export interface BeastForm extends CapsuleSize {
  readonly id: 'comet' | 'bull' | 'hawk' | 'golem';
  readonly damageMult: number;
  readonly cooldownMult: number;
  /** From the press to the blow, ms: a horn or a fist of stone has a way to come. */
  readonly landMs: number;
  /** The share of a blow it still feels. */
  readonly hide: number;
  readonly moveMult: number;
  readonly gravityMult: number;
  readonly jumpMult: number;
  /** What its wings do, for one that has them (powers/soar.ts): how fast it sails and climbs, and how slowly it sinks, m/s. */
  readonly soars?: { readonly mps: number; readonly climb: number; readonly sinks: number };
}
/** The form a player wears, or none. */
type Worn = Element | null | undefined;
export type SpellName = Exclude<DamageKind, 'physical'>;

// The player's own body, as player/Player.tsx makes it.
export const BASE_CAPSULE: CapsuleSize = { halfHeight: 0.5, radius: 0.4 };

export const BEAST_FORMS: Readonly<Record<Element, BeastForm>> = {
  fire:      { id: 'comet', halfHeight: 0.42, radius: 0.30, damageMult: 1.30, cooldownMult: 0.55, landMs: 0, hide: 0.75, moveMult: 1.40, gravityMult: 1.00, jumpMult: 1.05, soars: { mps: 13, climb: 7, sinks: 2.2 } },
  ice:       { id: 'bull',  halfHeight: 0.45, radius: 0.62, damageMult: 2.20, cooldownMult: 1.30, landMs: 130, hide: 0.50, moveMult: 0.70, gravityMult: 1.10, jumpMult: 0.80 },
  lightning: { id: 'hawk',  halfHeight: 0.62, radius: 0.30, damageMult: 1.25, cooldownMult: 0.70, landMs: 0, hide: 0.75, moveMult: 1.25, gravityMult: 0.55, jumpMult: 1.50, soars: { mps: 16, climb: 9, sinks: 1.4 } },
  arcane:    { id: 'golem', halfHeight: 0.70, radius: 0.50, damageMult: 2.40, cooldownMult: 1.40, landMs: 130, hide: 0.40, moveMult: 0.60, gravityMult: 1.20, jumpMult: 0.70 },
};

/** The form of an element, or null for a player in their own body. */
export function getBeastForm(element: Worn): BeastForm | null {
  return BEAST_FORMS[element as Element] || null;
}

export function formDamageMult(element: Worn): number {
  return getBeastForm(element)?.damageMult ?? 1;
}

export function formHide(element: Worn): number {
  return getBeastForm(element)?.hide ?? 1;
}

/** Over 1 is slower. */
export function formMeleeCooldownMult(element: Worn): number {
  return getBeastForm(element)?.cooldownMult ?? 1;
}

export function formLocomotion(element: Worn): Pick<BeastForm, 'moveMult' | 'gravityMult' | 'jumpMult'> {
  const f = getBeastForm(element);
  return {
    moveMult: f?.moveMult ?? 1,
    gravityMult: f?.gravityMult ?? 1,
    jumpMult: f?.jumpMult ?? 1,
  };
}

/** The body takes a form's shape, in place. Returns whether it did. */
export function setColliderToForm(collider: RAPIER.Collider | null | undefined, rapier: typeof RAPIER | null | undefined, form: CapsuleSize | null | undefined): boolean {
  if (!collider || !rapier || !form) return false;
  collider.setShape(new rapier.Capsule(form.halfHeight, form.radius));
  return true;
}

/** The body takes its own shape again. */
export function restoreBaseCollider(collider: RAPIER.Collider | null | undefined, rapier: typeof RAPIER | null | undefined, controller?: RAPIER.KinematicCharacterController | null): boolean {
  const ok = setColliderToForm(collider, rapier, BASE_CAPSULE);
  if (ok && controller && typeof controller.setApplyImpulsesToDynamicBodies === 'function') {
    controller.setApplyImpulsesToDynamicBodies(false);
  }
  return ok;
}

// The loaded spell picks the form.
const SPELL_TO_ELEMENT: Readonly<Record<SpellName, Element>> = { fireball: 'fire', iceball: 'ice', lightning: 'lightning', arcane: 'arcane' };

export function elementForSpell(activeSpell: string): Element {
  return SPELL_TO_ELEMENT[activeSpell as SpellName] || 'fire';
}

const ELEMENT_TO_SPELL = Object.fromEntries(Object.entries(SPELL_TO_ELEMENT).map(([spell, el]) => [el, spell])) as Record<Element, SpellName>;

/** A blow in a form: harder by the form's own measure, and with its element's spark, whatever spell has been turned to since. */
export function resolveFormMelee(rawDamage: number, element: Worn): { dealt: number; sparkType: DamageKind } {
  return {
    dealt: Math.round(rawDamage * formDamageMult(element)),
    sparkType: ELEMENT_TO_SPELL[element as Element] || 'physical',
  };
}
