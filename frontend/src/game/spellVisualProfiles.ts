// spellVisualProfiles.ts: what the caster's wand looks like with each element in it. Its hues are the canonical ones (theme/tokens.js MAGIC).
import { MAGIC } from '../theme/tokens.js';
import type { SpellId } from './spells.ts';

// Wand mesh: the handle stays a neutral material; the tip and gem carry the element IDENTITY
// from MAGIC (B2 unify — was legacy-drifted per wand).
export const WAND_CONFIGS: Readonly<Record<SpellId, { readonly handleColor: string; readonly tipColor: string; readonly gemColor: string }>> = {
  fireball: {
    handleColor: '#8B4513',
    tipColor: MAGIC.fire,
    gemColor: MAGIC.fire
  },
  iceball: {
    handleColor: '#4169E1',
    tipColor: MAGIC.ice,
    gemColor: MAGIC.ice
  },
  lightning: {
    handleColor: '#B8923A',
    tipColor: MAGIC.lightning,
    gemColor: MAGIC.lightning
  },
  arcane: {
    handleColor: '#5B2E86',
    tipColor: MAGIC.arcane,
    gemColor: MAGIC.arcane
  }
};
