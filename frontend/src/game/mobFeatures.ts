// mobFeatures.ts: what tells one kind of creature from another by its outline: boxes on its body (arms, ears, horns, a crest), sized from the body's own.
// Body-local: the body stands on y 0, and the head's middle is at bodyH + headH / 2, bodyD / 3.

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

// Two arms at the body's sides; `reach` tilts them forward.
const humanoidArms = (d: MobDims, { tone, reach = 0 }: { tone?: FeatureBox['tone']; reach?: number } = {}) => {
  const x = d.bodyW * 0.5 + d.bodyW * 0.11;
  const spec = (sx: number): FeatureBox => ({ box: [d.bodyW * 0.20, d.bodyH * 0.62, d.bodyD * 0.42], pos: [sx * x, d.bodyH * 0.52, 0], rot: [reach, 0, 0], ...(tone ? { tone } : {}) });
  return [spec(-1), spec(1)];
};

const FEATURES: Record<string, (d: MobDims) => FeatureBox[]> = {
  // An upright undead, arms reaching forward.
  zombie: (d) => humanoidArms(d, { reach: -0.5 }),
  villager: (d) => humanoidArms(d, {}),
  // Top-heavy: hunched shoulders and a crown of moss.
  moss_brute: (d) => [
    { box: [d.bodyW * 0.55, d.bodyH * 0.22, d.bodyD * 0.80], pos: [-d.bodyW * 0.45, d.bodyH * 0.95, 0], rot: [0, 0, 0.35], tone: 'dark' },
    { box: [d.bodyW * 0.55, d.bodyH * 0.22, d.bodyD * 0.80], pos: [ d.bodyW * 0.45, d.bodyH * 0.95, 0], rot: [0, 0, -0.35], tone: 'dark' },
    { box: [d.headW * 0.90, d.headH * 0.30, d.headD * 0.90], pos: [0, d.bodyH + d.headH * 1.05, d.bodyD / 3], tone: 'dark' },
  ],
  // Pointed ears and a tail.
  duskhound: (d) => [
    { box: [d.headW * 0.18, d.headH * 0.50, d.headD * 0.20], pos: [-d.headW * 0.30, d.bodyH + d.headH * 1.10, d.bodyD / 3], rot: [0, 0, 0.20] },
    { box: [d.headW * 0.18, d.headH * 0.50, d.headD * 0.20], pos: [ d.headW * 0.30, d.bodyH + d.headH * 1.10, d.bodyD / 3], rot: [0, 0, -0.20] },
    { box: [d.bodyW * 0.16, d.bodyH * 0.18, d.bodyD * 0.70], pos: [0, d.bodyH * 0.55, -d.bodyD * 0.70], rot: [0.50, 0, 0] },
  ],
  // Long feelers.
  skitterling: (d) => [
    { box: [d.headW * 0.13, d.headH * 1.50, d.headW * 0.13], pos: [-d.headW * 0.22, d.bodyH + d.headH * 1.75, d.bodyD / 3 + d.headD * 0.20], rot: [0.35, 0, 0.28] },
    { box: [d.headW * 0.13, d.headH * 1.50, d.headW * 0.13], pos: [ d.headW * 0.22, d.bodyH + d.headH * 1.75, d.bodyD / 3 + d.headD * 0.20], rot: [0.35, 0, -0.28] },
  ],
  // Ribs across the front.
  skeleton: (d) => [
    { box: [d.bodyW * 0.85, d.bodyH * 0.08, 0.04], pos: [0, d.bodyH * 0.62, d.bodyD / 2 + 0.02], tone: 'bone' },
    { box: [d.bodyW * 0.80, d.bodyH * 0.08, 0.04], pos: [0, d.bodyH * 0.45, d.bodyD / 2 + 0.02], tone: 'bone' },
    { box: [d.bodyW * 0.70, d.bodyH * 0.08, 0.04], pos: [0, d.bodyH * 0.28, d.bodyD / 2 + 0.02], tone: 'bone' },
    ...humanoidArms(d, { tone: 'bone' }), // bony arms at the sides
  ],
  // A crown of three charred spikes, seen from the front.
  emberhusk: (d) => [
    { box: [d.headW * 0.16, d.headH * 0.70, d.headD * 0.18], pos: [-d.headW * 0.30, d.bodyH + d.headH * 1.12, d.bodyD / 3], rot: [0, 0, 0.32], tone: 'dark' },
    { box: [d.headW * 0.16, d.headH * 0.90, d.headD * 0.18], pos: [0, d.bodyH + d.headH * 1.22, d.bodyD / 3], rot: [0, 0, 0], tone: 'dark' },
    { box: [d.headW * 0.16, d.headH * 0.70, d.headD * 0.18], pos: [d.headW * 0.30, d.bodyH + d.headH * 1.12, d.bodyD / 3], rot: [0, 0, -0.32], tone: 'dark' },
  ],
  // Horns.
  cow: (d) => [
    { box: [d.headW * 0.40, d.headH * 0.26, d.headD * 0.22], pos: [-d.headW * 0.58, d.bodyH + d.headH * 0.98, d.bodyD / 3], rot: [0, 0, 0.45], tone: 'bone' },
    { box: [d.headW * 0.40, d.headH * 0.26, d.headD * 0.22], pos: [ d.headW * 0.58, d.bodyH + d.headH * 0.98, d.bodyD / 3], rot: [0, 0, -0.45], tone: 'bone' },
  ],
};

/** The boxes of a creature; none for a kind that has no row. */
export const mobFeatures = (type: string, dims: MobDims): FeatureBox[] => FEATURES[type]?.(dims) ?? [];

function _hexScale(hex: string, k: number) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  const r = Math.round(((n >> 16) & 255) * k), g = Math.round(((n >> 8) & 255) * k), b = Math.round((n & 255) * k);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

/** Whether it stares with the hostile's red eyes: never a companion or anything that has joined the player. */
export const hasHostileEyes = (entity: { type?: string; isAlly?: boolean; isCompanion?: boolean; isResident?: boolean }, { passive }: { passive?: boolean }): boolean =>
  !passive && entity.type !== 'villager' && !entity.isAlly && !entity.isCompanion && !entity.isResident;

/** The authored colour for a feature of `tone` on a body of `baseColor`. */
export function featureColor(tone: FeatureBox['tone'], baseColor: string): string {
  if (tone === 'bone') return '#e6dcc4';
  if (tone === 'dark') return _hexScale(baseColor, 0.55);
  return baseColor;
}
