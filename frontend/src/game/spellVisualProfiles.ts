/**
 * spellVisualProfiles.ts — the per-element VISUAL personalities (pure data; S3-M2 T2):
 * ENERGY_PROFILE (projectile/impact/telegraph hues, intensities, turbulence) with
 * _defaultEnergy as the unknown-type fallback contract; SPARK_PROFILE (the GPU spark
 * burst recipes); WAND_CONFIGS (the caster's wand looks). Values verbatim from
 * EnhancedMagicSystem; the test locks the four-element coverage + the fallback.
 */
import { MAGIC } from '../theme/tokens.js';
import type { MotionStyle } from './spellMotion.ts';
import type { SpellId } from './spells.ts';

// B2 spell-color unify: spark + wand-mesh IDENTITY hues derive from the canonical MAGIC palette
// (theme/tokens), the one element-color SoT. The projectile core/glow (ENERGY_PROFILE below) is the
// deliberately "pushed-hot" W2-T4 hero VFX and stays hand-tuned — a documented derivative, not drift.
export const SPARK_PROFILE: Readonly<Record<SpellId, readonly [color: string, count: number]>> = {
    // [sparkColor, count] per element — identity hue from MAGIC.
    fireball:  [MAGIC.fire, 52],
    iceball:   [MAGIC.ice, 42],
    lightning: [MAGIC.lightning, 48],
    arcane:    [MAGIC.arcane, 46],
  };

/** What render/spellVfx.jsx draws a spell from; the words are its own branches. */
export interface Energy {
  readonly coreColor: string;
  readonly glowColor: string;
  readonly midColor: string;
  readonly glowIntensity: number;
  readonly glowScale: number;
  readonly glowOpacity: number;
  readonly flicker: number;
  readonly flickerSpeed: number;
  readonly capturePhase: number;
  readonly shape: 'teardrop' | 'shards' | 'bolt' | 'sigil' | 'sphere';
  readonly trail: 'embers' | 'shard' | 'segments' | 'ribbon';
  readonly impact: 'burst' | 'shatter' | 'fork' | 'rune';
  readonly motion: MotionStyle;
  readonly glowShape: 'conform' | 'none' | 'sphere';
}
export const ENERGY_PROFILE: Readonly<Record<SpellId, Energy>> = {
  fireball: {
    coreColor: '#FFF4D6',   // white-hot heart (blooms white, edges go orange)
    glowColor: '#FF7A1A',   // saturated fiery orange shell (spec §4 #FF7A3C, pushed hot)
    midColor: '#FFC24D',    // v7-S3.2: gold blackbody mid-stop (white->gold->orange ramp; consumed S3.4)
    glowIntensity: 7.0,     // v7-S3.2: push the ORANGE shape harder into HDR so the bloom HALO reads orange
    glowScale: 0.88,        // v7-S3.2: tighter halo -> denser orange, less diffuse pale wash
    glowOpacity: 0.12,      // v7-S3.2: RESTRAIN the additive shell (additive orange over a bright sky washes pale-pink; meshBasic can't go HDR) -> let the HDR emissive SHAPE (glowIntensity 7.0) bloom the orange halo instead
    flicker: 0.18,          // strong fiery turbulence (gameplay only)
    flickerSpeed: 14,
    capturePhase: 0.65,     // flattering frozen phase (sin arg) -> slightly expanded
    shape: 'teardrop',      // v7-S3.4: upward fiery teardrop (spellGeometry.buildFireTeardrop) -> was 'sphere' (round ball)
    trail: 'embers',        // W2-T4: soft turbulent ember taper
    impact: 'burst',        // W2-T4: expanding fireball burst
    motion: 'roil',         // v7-S3.1: turbulent, non-uniform, RISING (vs the old shared sin-pulse)
    glowShape: 'conform',   // v7-S3.3: anisotropic glow -> taller, conforms to the rising teardrop (not a round ball)
  },
  iceball: {
    coreColor: '#F2FCFF',   // crystalline white heart
    glowColor: '#9FD4E8',   // v7-S3.2: DESATURATED icy cyan (cold reads desaturated; was saturated #3FB7FF)
    midColor: '#6FC8E8',    // v7-S3.2: mid ice-cyan stop (white->cyan->deep-teal ramp; consumed S3.4/S3.5)
    glowIntensity: 5.0,     // W2-T4: shape is the hero — boost the crystal emissive
    glowScale: 0.86,
    glowOpacity: 0.14,      // v7-S3.2: lower -> crisp high-contrast facets, not a glow ball
    flicker: 0.07,          // crisp, low-turbulence (ice is sharp, not roiling)
    flickerSpeed: 7,
    capturePhase: 0.30,
    shape: 'shards',        // v7-S3.5: solid faceted shard cluster (spellGeometry.buildIceShards) -> was 'crystal' (dodecahedron)
    trail: 'shard',         // W2-T4: sharp thin shard streak
    impact: 'shatter',      // W2-T4: radial shard shatter
    motion: 'static',       // v7-S3.1: near-frozen, no tumble (cold reads as still)
    glowShape: 'none',      // v7-S3.5: DROP the additive cyan halo -> pure solid crystal + edge-bloom rim (no glow ball)
  },
  lightning: {
    coreColor: '#FFFFFF',   // pure electric white heart
    glowColor: '#C9B8FF',   // v7-S3.2: white-VIOLET (resolves the ice/lightning blue collision; lightning=highest value, was #86B8FF)
    midColor: '#E0DCFF',    // v7-S3.2: pale electric mid-stop (near-white -> violet fringe)
    glowIntensity: 5.5,     // W2-T4: shape is the hero — boost the bolt emissive
    glowScale: 0.74,        // thin, jagged — lightning is a hot line, not a ball
    glowOpacity: 0.18,
    flicker: 0.34,          // jagged, high-frequency electric jitter (gameplay only)
    flickerSpeed: 26,
    capturePhase: 1.10,     // frozen at a jagged-but-flattering peak
    shape: 'bolt',
    trail: 'segments',      // W2-T4: thin jagged lightning segments
    impact: 'fork',         // W2-T4: forked flash + chain segment
    motion: 'strobe',       // v7-S3.1: discontinuous on/off flash, erratic (vs smooth pulse)
    glowShape: 'none',      // v7-S3.3: DROP the round glow sphere -> the bolt reads as a hot WIRE, not a ball
  },
  arcane: {
    coreColor: '#FBEEFF',   // luminous near-white violet heart
    glowColor: '#B84DFF',   // saturated purple-magenta shell (spec §4 #B36BFF, pushed)
    midColor: '#5FE6D6',    // v7-S3.2: cyan split-complementary ACCENT -> arcane is the only DUOTONE element (consumed S3.7)
    glowIntensity: 5.2,     // W2-T4: shape is the hero — boost the sigil emissive
    glowScale: 0.90,
    glowOpacity: 0.22,
    flicker: 0.14,          // gentle swirling pulse
    flickerSpeed: 10,
    capturePhase: 0.50,
    shape: 'sigil',         // W2-T4: rotating sigil orb (rings + rune glyph)
    trail: 'ribbon',        // W2-T4: flat double-sided arcane ribbon
    impact: 'rune',         // W2-T4: imploding rune ring
    motion: 'orbit',        // v7-S3.1: smooth orbital rotation, no scale-breathing (hypnotic/uncanny)
    glowShape: 'sphere',    // v7-S3.3: round halo suits the orbital wheel (rune-wheel geom comes in S3.7)
  },
};

export const _defaultEnergy: Energy = {
  coreColor: '#FFFFFF', glowColor: '#46E0FF', midColor: '#A0EFFF', glowIntensity: 3.4,
  glowScale: 0.9, glowOpacity: 0.22, flicker: 0.12, flickerSpeed: 10,
  capturePhase: 0.5, shape: 'sphere', trail: 'embers', impact: 'burst', motion: 'pulse', glowShape: 'sphere',
};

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
