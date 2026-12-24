// emotes.ts — the eight things a friend can say without typing: a gesture of the body and a picture over the head.
//
// There is no chat, so these carry it all between children who may share no language: each picture is one bold shape
// that reads at 20 m, and its label is only for the picker. Friends.tsx draws them; a picker draws EMOTES[kind].icon as
// SVG in a 0 0 64 64 box: a part with `w` is a round-capped stroke that wide, one without is a fill.

import type { CoopLine } from './coopStrings.ts';
import type { BONES } from '../../render/heroBody.tsx';

/** How long an emote plays, ms. */
export const EMOTE_MS = 2500;

const INK = '#1A1412';
const ROUND_FACE = 'M32 5 A27 27 0 1 0 32 59 A27 27 0 1 0 32 5 Z';
/** A picture's parts, in drawing order. */
export type Picture = readonly Readonly<{ d: string; c: string; w?: number }>[];
const icon = (...parts: [d: string, c: string, w?: number][]): Picture => Object.freeze(parts.map(([d, c, w]) => Object.freeze(w ? { d, c, w } : { d, c })));

export type EmoteKind = 'wave' | 'cheer' | 'help' | 'follow' | 'thanks' | 'laugh' | 'ready' | 'sorry';

export const EMOTES: Readonly<Record<EmoteKind, Readonly<{ labelKey: CoopLine; icon: Picture }>>> = Object.freeze({
  wave: Object.freeze({ labelKey: 'coop.emote.wave', icon: icon(
    ['M21 36 L15 19 M30 32 L28 10 M39 32 L42 11 M47 36 L55 21 M20 49 L8 39', '#E8963A', 8.5],
    ['M17 35 Q33 26 51 35 L48 50 Q43 61 33 61 Q22 61 18 50 Z', '#E8963A']) }),
  cheer: Object.freeze({ labelKey: 'coop.emote.cheer', icon: icon(
    ['M32 4 L40.5 22 L60 24.5 L45.8 38 L49.5 57.5 L32 48 L14.5 57.5 L18.2 38 L4 24.5 L23.5 22 Z', '#F2B01E']) }),
  help: Object.freeze({ labelKey: 'coop.emote.help', icon: icon(
    ['M32 11 L32 37', '#D92B4B', 13], ['M32 46 A7.5 7.5 0 1 0 32 61 A7.5 7.5 0 1 0 32 46 Z', '#D92B4B']) }),
  follow: Object.freeze({ labelKey: 'coop.emote.follow', icon: icon(
    ['M9 32 L50 32 M34 14 L52 32 L34 50', '#2468C8', 11]) }),
  thanks: Object.freeze({ labelKey: 'coop.emote.thanks', icon: icon(
    ['M32 58 C10 42 4 32 4 22 C4 6 25 3 32 17 C39 3 60 6 60 22 C60 32 54 42 32 58 Z', '#E8416B']) }),
  laugh: Object.freeze({ labelKey: 'coop.emote.laugh', icon: icon(
    [ROUND_FACE, '#F7C52E'], ['M15 27 Q21 18 27 27 M37 27 Q43 18 49 27', INK, 4.5],
    ['M16 35 L48 35 Q46 53 32 53 Q18 53 16 35 Z', INK], ['M24 48 Q32 42 40 48 Q32 54 24 48 Z', '#E8416B']) }),
  ready: Object.freeze({ labelKey: 'coop.emote.ready', icon: icon(['M10 34 L26 50 L55 15', '#1F9A5A', 12]) }),
  sorry: Object.freeze({ labelKey: 'coop.emote.sorry', icon: icon(
    [ROUND_FACE, '#8FC4EE'], ['M14 27 L24 22 M50 27 L40 22 M22 49 Q32 38 42 49', INK, 4.5],
    ['M18 32 A3.5 3.5 0 1 0 25 32 A3.5 3.5 0 1 0 18 32 Z M39 32 A3.5 3.5 0 1 0 46 32 A3.5 3.5 0 1 0 39 32 Z', INK],
    ['M47 36 Q55 47 47 51 Q39 47 47 36 Z', '#2468C8']) }),
});

export const EMOTE_KINDS = Object.freeze(Object.keys(EMOTES)) as readonly EmoteKind[];

/** The sleeping mark over a friend who stepped away; drawn with no bubble. */
export const ASLEEP_ICON = icon(
  ['M8 34 L30 34 L8 58 L30 58', '#F4ECDC', 6.5], ['M36 8 L54 8 L36 28 L54 28', '#F4ECDC', 5.5]);

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Eased in over `inS` from 0 and out over `outS` before `endS`. */
export function envelope(t: number, inS: number, outS: number, endS: number) {
  const v = Math.min(clamp01(t / inS), clamp01((endS - t) / outS));
  return v * v * (3 - 2 * v);
}

/** Turns bone `b` toward the angles by weight `w`. */
export type Mix = (b: number, x: number, y: number, z: number, w: number) => void;

/**
 * The gesture of `kind`, `t` seconds in, laid over the pose the body already holds. `B` maps a bone's name to its index
 * and `mix(bone, x, y, z, w)` turns that bone toward the angles by weight `w` (Friends.tsx says how its bones turn).
 * Returns how high the body hops, m. The legs are left to the walk, so a friend can wave on the run; the sword hand is
 * the right, so what one hand does is done by the left. Allocates nothing.
 */
export function gesture(kind: EmoteKind, t: number, B: typeof BONES, mix: Mix) {
  const w = envelope(t, 0.18, 0.3, EMOTE_MS / 1000);
  if (w <= 0) return 0;
  const beat = Math.sin(t * 11);
  switch (kind) {
    case 'wave':
      mix(B.armL, 0.1, 0, 2.35, w);
      mix(B.foreL, -0.15, 0, 0.35 + 0.5 * beat, w);
      mix(B.head, -0.08, 0.1, -0.14, w * 0.8);
      mix(B.spine, 0, 0, -0.08, w);
      return 0;
    case 'cheer': {
      const hop = Math.abs(Math.sin(t * 6.5));
      mix(B.armL, -0.25, 0, 2.7 + 0.15 * beat, w);
      mix(B.foreL, -0.2, 0, 0, w);
      mix(B.armR, -0.25, 0, -2.7 - 0.15 * beat, w);
      mix(B.foreR, -0.2, 0, 0, w);
      mix(B.handR, 1.35, 0, 0, w);
      mix(B.head, -0.3, 0, 0, w);
      return 0.32 * hop * w;
    }
    case 'help': {
      const cross = Math.sin(t * 9);
      mix(B.armL, -0.2, 0, 2.75 - 0.45 * cross, w);
      mix(B.foreL, -0.1, 0, 0.3, w);
      mix(B.armR, -0.2, 0, -2.75 + 0.45 * cross, w);
      mix(B.foreR, -0.1, 0, -0.3, w);
      mix(B.handR, 1.2, 0, 0, w);
      mix(B.head, -0.2, 0, 0.12 * cross, w);
      return 0.1 * Math.abs(cross) * w;
    }
    case 'follow': {
      const pull = 0.5 + 0.5 * Math.sin(t * 7);
      mix(B.armL, -1.55 + 0.25 * pull, 0.35, 0.1, w);
      mix(B.foreL, -0.25 - 1.75 * pull, 0, 0, w);
      mix(B.spine, -0.1 * pull, 0.3, 0, w);
      mix(B.head, 0, -0.2, 0.08, w * 0.7);
      return 0;
    }
    case 'thanks': {
      const bow = envelope(t, 0.45, 0.6, 2.1);
      mix(B.spine, 0.6, 0, 0, bow);
      mix(B.head, 0.22, 0, 0, bow);
      mix(B.armL, -0.7, -0.75, 0.1, w);
      mix(B.foreL, -1.75, -0.3, 0, w);
      mix(B.armR, 0.35, 0, -0.75, w);
      return 0;
    }
    case 'laugh': {
      const shake = Math.sin(t * 24);
      mix(B.spine, -0.22 + 0.06 * shake, 0, 0.05 * beat, w);
      mix(B.head, -0.42 + 0.08 * shake, 0, 0.1 * beat, w);
      mix(B.armL, -0.6, -0.65, 0.25, w);
      mix(B.foreL, -1.5, 0, 0, w);
      mix(B.armR, -0.35, 0, -0.45 + 0.05 * shake, w);
      return 0.025 * Math.abs(shake) * w;
    }
    case 'ready': {
      const up = envelope(t, 0.3, 0.3, EMOTE_MS / 1000);
      mix(B.armR, -2.75, -0.15, -0.1, up);
      mix(B.foreR, -0.15, 0, 0, up);
      mix(B.handR, 1.45, 0, 0, up);
      mix(B.armL, -0.35, 0, 0.75, w);
      mix(B.foreL, -1.7, -0.6, 0, w);
      mix(B.head, -0.25, 0, 0, w);
      mix(B.spine, -0.12, 0.12, 0, w);
      return 0.12 * Math.abs(Math.sin(Math.min(t, 0.45) * 7)) * w;
    }
    case 'sorry':
      mix(B.head, 0.3, 0.18 * Math.sin(t * 3), 0.1, w);
      mix(B.spine, 0.2, 0, 0, w);
      mix(B.armL, -2.5, -0.35, 0.35, w);
      mix(B.foreL, -1.95 + 0.12 * beat, 0, 0, w);
      return 0;
    default:
      return 0;
  }
}
