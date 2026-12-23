// beastForms.ts: the four beasts a player becomes. What each is made of, where it stands under the body, and which of its
// clips it plays for what its player is doing (beastPose). render/BeastBody.tsx draws one, for the player themselves
// (render/BeastAvatar.jsx) and for a friend (net/ui/Friends.jsx).
import cometUrl from './models/form-comet.glb?url';
import bullUrl from './models/form-bull.glb?url';
import hawkUrl from './models/form-hawk.glb?url';
import golemUrl from './models/form-golem.glb?url';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.js';
import { BEAST_FORMS } from '../game/beasts.js';
import { CONTROLLER_OFFSET } from '../game/kinematicMove.js';
import type { LayerPose } from './clipLayers.ts';

export type Element = 'fire' | 'ice' | 'lightning' | 'arcane';

/** Each element's light: the glow of its magic, and the near-white heart of it. */
export const ELEMENT_COLOR = Object.freeze({
  fire: { glow: '#FF6A2C', core: '#FFE3C0' },
  ice: { glow: '#6FC8FF', core: '#DCF3FF' },
  lightning: { glow: '#FFE066', core: '#FFFBDC' },
  arcane: { glow: '#B36BFF', core: '#EAD9FF' },
});

interface BeastForm {
  url: string;
  loops: readonly string[];
  held: readonly string[];
  /** How tall it stands, m; the middle of its light, over its feet; how near its middle a camera would be inside it. */
  height: number;
  heart: readonly [number, number, number];
  reach: number;
}

export const BEASTS: Readonly<Record<Element, BeastForm>> = Object.freeze({
  fire: { url: cometUrl, loops: ['idle', 'walk', 'glide', 'flap'], held: ['bite', 'breath', 'roar', 'hit'], height: 1.8, heart: [0, 0.9, 0.5], reach: 1.5 },
  ice: { url: bullUrl, loops: ['idle', 'walk', 'run', 'leap'], held: ['strike', 'stamp', 'roar', 'hit'], height: 1.9, heart: [0, 1.4, 0.2], reach: 1.35 },
  lightning: { url: hawkUrl, loops: ['idle', 'run', 'glide', 'dive'], held: ['strike', 'roar', 'hit'], height: 1.9, heart: [0, 1.3, 0.1], reach: 1.0 },
  arcane: { url: golemUrl, loops: ['idle', 'walk', 'run', 'leap'], held: ['windup', 'strike', 'roar', 'hit'], height: 2.3, heart: [0, 1.3, 0.2], reach: 1.25 },
});
export const BEAST_ELEMENTS = Object.keys(BEASTS) as Element[];
export const isBeast = (el: unknown): el is Element => typeof el === 'string' && Object.hasOwn(BEASTS, el);

/** The avatar's group hangs this far under the body's centre (the capsule's centre is the rigid body's origin). */
export const FEET_OFFSET = -0.9;
/** Where a form's feet stand inside that group: its capsule (game/beasts.js) rests the centre halfHeight + radius + the
 *  controller's offset over the floor. */
export const formLift = (el: Element) => {
  const form = BEAST_FORMS[el];
  return -(form.halfHeight + form.radius + CONTROLLER_OFFSET) - FEET_OFFSET;
};

/** The first-person eye over the avatar's group, and how near it a camera that the follow did not place counts as it. */
export const EYE_LOCAL_Y = EYE_HEIGHT_M - FEET_OFFSET;
export const FIRST_PERSON_M = 1.0;

/** What a beast's player is doing this frame. Stamps are on performance.now()'s clock, ms, 0 for never. */
export interface BeastDeed {
  /** Over the ground and up, m/s; `ahead` is the share of the ground speed that is forward of the look, -1 to 1. */
  speed: number; ahead: number; vy: number;
  grounded: boolean;
  bornAt: number; strikeAt: number; hurtAt: number;
  /** When its power went, on the world's clock, ms. */
  powerAt: number;
}

/** The pose to play, how far the body is lifted off the ground it runs on, m, and pitched, radians. */
export interface BeastPose extends LayerPose { lift: number; pitch: number }
export const makeBeastPose = (): BeastPose => ({ loop: 'idle', rate: 1, held: null, t: 0, lift: 0, pitch: 0 });

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
/** Its first roar waits for the body to have grown. */
const ROAR_AFTER_MS = 250;
const ROAR_MS: Record<Element, number> = { fire: 900, ice: 1100, lightning: 1000, arcane: 1300 };
const STRIKE: Record<Element, { clip: string; ms: number }> = {
  fire: { clip: 'bite', ms: 330 }, ice: { clip: 'strike', ms: 450 }, lightning: { clip: 'strike', ms: 450 }, arcane: { clip: 'strike', ms: 600 },
};
const HURT_MS = 300;

/** Which clips `el` plays for deed `d`, into `out`. `now` is performance.now(), `wnow` the world's clock. */
export function beastPose(el: Element, d: BeastDeed, now: number, wnow: number, out: BeastPose): BeastPose {
  const { speed, vy, grounded } = d;
  const back = d.ahead < -0.3 ? -1 : 1;
  out.held = null; out.t = 0; out.lift = 0; out.rate = 1;
  out.pitch = grounded ? 0 : clamp(-vy * 0.03, -0.35, 0.5);
  const go = (loop: string, rate = 1) => { out.loop = loop; out.rate = rate; };
  const hold = (clip: string, seconds: number) => { out.held = clip; out.t = seconds; };
  const power = d.powerAt > 0 ? wnow - d.powerAt : Infinity;

  if (el === 'fire') {
    // It walks while there is time to, and is on the wing past that.
    if (!grounded) go(vy < -5 ? 'glide' : 'flap', vy > 1 ? 1.5 : 1.1);
    else if (speed < 0.4) go('idle');
    else if (speed < 4.5) go('walk', back * clamp(speed / 1.44, 0.7, 2.4));
    else { go('flap', 1.35); out.lift = 0.5; out.pitch = 0.08; }
    if (power < 460) { go('glide'); out.lift = 0.55; out.pitch = 0.12; }
  } else if (el === 'ice') {
    if (!grounded && power > 900) go('leap');
    else if (speed < 0.4) go('idle');
    else if (speed < 2.6) go('walk', back * clamp(speed / 1.2, 0.7, 2));
    else go('run', back * clamp(speed / 5.5, 0.7, 1.9));
  } else if (el === 'lightning') {
    if (!grounded && vy < -9) { go('dive'); out.pitch = 0; } else if (speed > 3.5) go(!grounded && vy < -0.5 ? 'glide' : 'run', 1.15);
    else go('idle');
    if (power < 430) go('run', 1.9);
    else if (power < 720) { go('dive'); out.pitch = 0; }
  } else {
    if (!grounded) go('leap');
    else if (speed < 0.3) go('idle');
    else if (speed < 1.7) go('walk', back * clamp(speed / 0.6, 0.7, 2.4));
    else go('run', back * clamp(speed / 4.6, 0.6, 1.7));
    out.pitch *= 0.4;
  }

  const born = now - d.bornAt - ROAR_AFTER_MS;
  if (born >= 0 && born < ROAR_MS[el]) hold('roar', born / 1000);
  const hurt = d.hurtAt > 0 ? now - d.hurtAt : Infinity;
  if (hurt < HURT_MS) hold('hit', hurt / 1000);
  const struck = d.strikeAt > 0 ? now - d.strikeAt : Infinity;
  if (struck < STRIKE[el].ms) hold(STRIKE[el].clip, struck / 1000);
  if (el === 'fire' && power < 500) hold('breath', 0.2 + power / 1000);
  else if (el === 'ice' && power > 130 && power < 880) hold('stamp', (power - 130) / 1000); // its hooves come down as the charge ends
  else if (el === 'lightning' && power > 640 && power < 1000) hold('strike', 0.14 + (power - 640) / 1000);
  else if (el === 'arcane' && power < 1100) { if (power < 520) hold('windup', (power / 520) * 0.5); else hold('strike', (power - 520) / 1000); }
  return out;
}

const RATE_TURN = 9;
/** The way a beast faces: where it goes, as far round as a body can turn from its look, and the look itself while it strikes
 *  or stands. Eases `yaw` (relative to the look) toward it and returns the new one; `side` is the share of the ground speed to
 *  the look's left. */
export function faceWay(yaw: number, d: BeastDeed, side: number, striking: boolean, dt: number): number {
  const going = d.speed > 1.5 && !striking;
  const to = going ? clamp(Math.atan2(d.ahead < -0.3 ? -side : side, Math.abs(d.ahead)), -1.2, 1.2) : 0;
  return yaw + (to - yaw) * (1 - Math.exp(-RATE_TURN * dt));
}
