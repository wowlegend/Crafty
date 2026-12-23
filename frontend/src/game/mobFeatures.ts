// mobFeatures.js — pure per-type silhouette-accessory specs (T1 of the mob-distinctness milestone,
// spec: docs/superpowers/specs/2026-06-14-crafty-mob-distinctness-design.md). Each spec is an
// axis-aligned BOX in the MobModel body-local space (body centered at y=bodyH/2, spanning y∈[0,bodyH];
// head centered at y=bodyH+headH/2, z=bodyD/3). T3 maps these to <mesh> boxes with the SAME toon
// material + inverted-hull outline as the body, so a featured mob reads as ONE creature whose
// SILHOUETTE (not just color) identifies the species. Static geometry only (capture-deterministic).
//
// Positions/sizes are DERIVED from the body dims so features scale with each type's size.

import type { Triple } from '../types/place.ts';

/** A box of a body, body-local: metres, `rot` radians, `tone` its colour's rule (featureColor). */
export interface FeatureBox {
  pos: Triple; box: Triple; rot?: Triple; tone?: 'bone' | 'dark' | 'ember';
  /** Its own head already wears a crest: an elite of the type wears it in ember. */
  crest?: boolean;
  /** Part of an elite's crest or banner: it casts no shadow. */
  elite?: boolean;
}
/** A body's and a head's box, resolved. */
export interface MobDims { bodyW: number; bodyH: number; bodyD: number; headW: number; headH: number; headD: number }

// Humanoid ARMS (B5 mob-art): two boxes at the body sides — the silhouette cue that reads an upright mob
// as a CREATURE with limbs, not a box-stack torso. `reach` tilts them forward (the zombie shamble); `tone`
// shades them (skeleton = bone). Derived from the body dims so they scale per type; static (capture-safe).
const humanoidArms = (d: MobDims, { tone, reach = 0 }: { tone?: FeatureBox['tone']; reach?: number } = {}) => {
  const x = d.bodyW * 0.5 + d.bodyW * 0.11;
  const spec = (sx: number): FeatureBox => ({ box: [d.bodyW * 0.20, d.bodyH * 0.62, d.bodyD * 0.42], pos: [sx * x, d.bodyH * 0.52, 0], rot: [reach, 0, 0], ...(tone ? { tone } : {}) });
  return [spec(-1), spec(1)];
};

const FEATURES: Record<string, (d: MobDims) => FeatureBox[]> = {
  // upright undead -> a humanoid SHAMBLE: forward-reaching arms (the iconic zombie silhouette).
  zombie: (d) => humanoidArms(d, { reach: -0.5 }),
  // upright settler -> plain humanoid arms hanging at the sides (reads as a person, not a box).
  villager: (d) => humanoidArms(d, {}),
  // rare heavy tank -> a looming, top-heavy BRUTE: hunched shoulder slabs + a head moss-crown.
  moss_brute: (d) => [
    { box: [d.bodyW * 0.55, d.bodyH * 0.22, d.bodyD * 0.80], pos: [-d.bodyW * 0.45, d.bodyH * 0.95, 0], rot: [0, 0, 0.35], tone: 'dark' },
    { box: [d.bodyW * 0.55, d.bodyH * 0.22, d.bodyD * 0.80], pos: [ d.bodyW * 0.45, d.bodyH * 0.95, 0], rot: [0, 0, -0.35], tone: 'dark' },
    { box: [d.headW * 0.90, d.headH * 0.30, d.headD * 0.90], pos: [0, d.bodyH + d.headH * 1.05, d.bodyD / 3], tone: 'dark' },
  ],
  // fast quad hunter -> a HOUND: pointed ears + a down-back tail.
  duskhound: (d) => [
    { box: [d.headW * 0.18, d.headH * 0.50, d.headD * 0.20], pos: [-d.headW * 0.30, d.bodyH + d.headH * 1.10, d.bodyD / 3], rot: [0, 0, 0.20] },
    { box: [d.headW * 0.18, d.headH * 0.50, d.headD * 0.20], pos: [ d.headW * 0.30, d.bodyH + d.headH * 1.10, d.bodyD / 3], rot: [0, 0, -0.20] },
    { box: [d.bodyW * 0.16, d.bodyH * 0.18, d.bodyD * 0.70], pos: [0, d.bodyH * 0.55, -d.bodyD * 0.70], rot: [0.50, 0, 0] },
  ],
  // tiny swarmer -> an INSECT: long antennae arcing up off the head front-top (taller so they read on
  // the small low body, where the spider-sprawl already carries the rest of the silhouette).
  skitterling: (d) => [
    { box: [d.headW * 0.13, d.headH * 1.50, d.headW * 0.13], pos: [-d.headW * 0.22, d.bodyH + d.headH * 1.75, d.bodyD / 3 + d.headD * 0.20], rot: [0.35, 0, 0.28] },
    { box: [d.headW * 0.13, d.headH * 1.50, d.headW * 0.13], pos: [ d.headW * 0.22, d.bodyH + d.headH * 1.75, d.bodyD / 3 + d.headD * 0.20], rot: [0.35, 0, -0.28] },
  ],
  // fast bony hostile -> a SKELETON: rib slats across the torso front.
  skeleton: (d) => [
    { box: [d.bodyW * 0.85, d.bodyH * 0.08, 0.04], pos: [0, d.bodyH * 0.62, d.bodyD / 2 + 0.02], tone: 'bone' },
    { box: [d.bodyW * 0.80, d.bodyH * 0.08, 0.04], pos: [0, d.bodyH * 0.45, d.bodyD / 2 + 0.02], tone: 'bone' },
    { box: [d.bodyW * 0.70, d.bodyH * 0.08, 0.04], pos: [0, d.bodyH * 0.28, d.bodyD / 2 + 0.02], tone: 'bone' },
    ...humanoidArms(d, { tone: 'bone' }), // bony arms at the sides
  ],
  // charred night-siege husk -> a jagged charred head-CREST (a 3-spike crown, centre tallest, sides
  // splayed) on the head top — reads front-on (unlike a back-crest, which a front view hides). `crest`: an
  // elite husk wears this crown in ember in place of the elite crest (src/night/eliteLook.js), at the same spot.
  emberhusk: (d) => [
    { box: [d.headW * 0.16, d.headH * 0.70, d.headD * 0.18], pos: [-d.headW * 0.30, d.bodyH + d.headH * 1.12, d.bodyD / 3], rot: [0, 0, 0.32], tone: 'dark', crest: true },
    { box: [d.headW * 0.16, d.headH * 0.90, d.headD * 0.18], pos: [0, d.bodyH + d.headH * 1.22, d.bodyD / 3], rot: [0, 0, 0], tone: 'dark', crest: true },
    { box: [d.headW * 0.16, d.headH * 0.70, d.headD * 0.18], pos: [d.headW * 0.30, d.bodyH + d.headH * 1.12, d.bodyD / 3], rot: [0, 0, -0.32], tone: 'dark', crest: true },
  ],
  // passive livestock -> horns angled up-out off the head sides (bigger so they read).
  cow: (d) => [
    { box: [d.headW * 0.40, d.headH * 0.26, d.headD * 0.22], pos: [-d.headW * 0.58, d.bodyH + d.headH * 0.98, d.bodyD / 3], rot: [0, 0, 0.45], tone: 'bone' },
    { box: [d.headW * 0.40, d.headH * 0.26, d.headD * 0.22], pos: [ d.headW * 0.58, d.bodyH + d.headH * 0.98, d.bodyD / 3], rot: [0, 0, -0.45], tone: 'bone' },
  ],
};

// The types that carry silhouette features. pig (a stout quadruped) + spider (its 8-leg sprawl carries it)
// stay plain; the upright humanoids (zombie/skeleton/villager) now carry ARMS (B5) so they read as creatures.
/** @internal Exported for the tests that enumerate it. */
export const FEATURED_TYPES = Object.keys(FEATURES);

// mobFeatures(type, dims) -> array of accessory box specs (empty for unfeatured types / missing dims).
// dims = { bodyW, bodyH, bodyD, headW, headH, headD } (MobModel's resolved body/head box dimensions).
export function mobFeatures(type: string, dims: MobDims | null | undefined): FeatureBox[] {
  const fn = FEATURES[type];
  if (!fn || !dims) return [];
  return fn(dims);
}

// Moved here from MobModel.jsx 2026-08-11 so it is node-importable and the tone system owns its own
// colour rule. `dark` needs a Color to scale, so the scratch lives here too.
function _hexScale(hex: string, k: number) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  const r = Math.round(((n >> 16) & 255) * k), g = Math.round(((n >> 8) & 255) * k), b = Math.round((n & 255) * k);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

/**
 * Does this mob render the glowing red hostile eyes?
 *
 * THREE conditions, and the gate that guarded them could only see one. It grepped MobModel.jsx for the
 * token `!entity.isAlly` appearing ANYWHERE in the file — which the ally-attack branch two hundred lines
 * up would have satisfied on its own, and which says nothing about the other two terms or about the
 * operator joining them. The rule it exists to protect (W1: a soulbound companion must not stare at you
 * with hostile eyes) is a boolean over three fields, so it belongs here as a boolean over three fields
 * where a truth table can be run against it.
 * `mobConfig` is the MOB_TYPES row for `entity.type`.
 */
export function hasHostileEyes(entity: { type?: string; isAlly?: boolean; isCompanion?: boolean } | null | undefined, mobConfig: { passive?: boolean } | null | undefined): boolean {
  if (!entity || !mobConfig) return false;
  return !mobConfig.passive && entity.type !== 'villager' && !entity.isAlly && !entity.isCompanion;
}

/** The authored colour for a feature of `tone` on a body of `baseColor`. */
export function featureColor(tone: FeatureBox['tone'], baseColor: string): string {
  if (tone === 'bone') return '#e6dcc4';
  if (tone === 'ember') return '#FF7A2A'; // an elite's crest and a captain's flag (src/night/eliteLook.js)
  if (tone === 'dark') return _hexScale(baseColor, 0.55);
  return baseColor;
}
