// shapes.ts: what each performed move does to whom it meets (recorded.ts). When it strikes, where its edge goes and how far it carries the
// one who swings all come from the recording; damage is a share of the weapon's own.
import type { Shape } from '../recorded.ts';
import type { Style } from '../../game/weapons.ts';
import { GIVES, type Stage } from '../charge.ts';
import type { BlowShape, Force, Reaction } from '../types.ts';

/** The hero's answers to being hit, and its defence: the same with any weapon. */
export const HERO_SHAPES = {
  parry: { next: 150, out: 220, turn: 14 },
  guardHit: { next: 200, out: 120 },
  guardBreak: {},
  dodgeL: { safe: [30, 250], next: 250, out: 280, turn: 9, aside: [[0, 0], [49, 0.17], [99, 0.45], [148, 0.78], [197, 1.12], [246, 1.42], [296, 1.62], [345, 1.75], [394, 1.8], [460, 1.8]] },
  dodgeR: { safe: [30, 250], next: 250, out: 280, turn: 9, aside: [[0, 0], [49, -0.17], [99, -0.45], [148, -0.78], [197, -1.12], [246, -1.42], [296, -1.62], [345, -1.75], [394, -1.8], [460, -1.8]] },
  dodgeB: { safe: [20, 240], next: 260, out: 300 },
  dodgeF: { safe: [30, 280], next: 300, out: 340 },
  flinchF: { clip: 'hurtF' }, flinchB: { clip: 'hurtB' }, flinchL: { clip: 'hurtL' }, flinchR: { clip: 'hurtR' },
  reelF: {}, reelB: {},
  reelL: { aside: [[0, 0], [83, -0.181], [167, -0.282], [250, -0.387], [333, -0.448], [417, -0.488], [700, -0.515]] },
  reelR: { aside: [[0, 0], [83, 0.2], [167, 0.32], [250, 0.45], [333, 0.53], [417, 0.58], [700, 0.622]] },
  knockF: {}, knockB: {}, rise: {},
} satisfies Record<string, Shape>;

interface Arm { force: Force; edge: readonly [number, number]; kind: BlowShape['kind']; poise: number; push: number; lights: readonly number[] }
/** Each kind of weapon: how hard its light blow lands, which part of it cuts (metres from the grip), and what each light of its string is worth.
 *  A second of anyone's string does about three times the weapon's own damage; a slow one a sixth more, for it is easier to be hit behind. */
const ARMS: Readonly<Record<Style, Arm>> = {
  sword: { force: 2, edge: [0.1, 0.92], kind: 'edge', poise: 20, push: 0.4, lights: [1, 1, 1.6] },
  knives: { force: 1, edge: [0.02, 0.5], kind: 'edge', poise: 11, push: 0.2, lights: [0.65, 0.65, 0.65, 0.8, 1.6] },
  spear: { force: 2, edge: [0.3, 1.3], kind: 'point', poise: 24, push: 0.6, lights: [1, 1, 1.5] },
  axe: { force: 3, edge: [0.2, 0.8], kind: 'edge', poise: 34, push: 0.7, lights: [1.3, 1.3, 2] },
  great: { force: 4, edge: [0.15, 1.25], kind: 'edge', poise: 55, push: 1.1, lights: [1.7, 1.7, 2.5] },
  hammer: { force: 5, edge: [0.35, 0.8], kind: 'blunt', poise: 80, push: 1.4, lights: [2, 2.1, 3] },
};
const up = (f: Force, by: number) => Math.min(5, f + by) as Force;

/** The moves of one kind of weapon. A giant's reach goes further: `long` times. */
export function armShapes(style: Style, long = 1): Record<string, Shape> {
  const a = ARMS[style], edge = [a.edge[0], a.edge[1] * long] as const, pace = { sword: 1, knives: 0.7, spear: 1.05, axe: 1.2, great: 1.45, hammer: 1.7 }[style];
  // A great blow is great for what is swung: a hammer's more than a knife's, as its string is.
  const weight = (a.lights[a.lights.length - 1] / 1.6) ** 0.55, big = (d: number, more: number, poise: number, push: number, least?: Reaction) => blow(Math.round(d * weight * 100) / 100, more, poise, push, least);
  const blow = (damage: number, more: number, poise: number, push: number, least?: Reaction): BlowShape => ({ damage, force: up(a.force, more), poise: a.poise * poise, kind: a.kind, push: a.push * push, ...(least && { least }) });
  const turn = (t: number) => t / pace;
  const charged = (held: Stage): Shape => {
    const g = GIVES[held];
    return {
      clip: 'charged', held, turn: turn(8), edge: [a.edge[0], edge[1] * g.reach], tell: 'heavy', blow: { ...big(3.6 * g.damage, 3, 5, 5 * g.push, 'knockdown'), guard: 'heavy' },
      ...(style === 'sword' && { live: [[285, 410]] }), ...(style === 'great' && { live: [[470, 640]] }),
    };
  };
  /** A leap's blow with all that was held for in it: as great as the one on the ground. An axe stays in the hand, and tears up nothing. */
  const plunge = (held: Stage): Shape => {
    const g = GIVES[held];
    return { clip: 'fall', ...(style !== 'axe' && { held }), turn: turn(8), edge: [a.edge[0], edge[1] * g.reach], tell: 'heavy', blow: { ...big(3.6 * g.damage, 3, 5, 3 * g.push, 'knockdown'), guard: 'heavy' } };
  };
  const out: Record<string, Shape> = {
    heavy: { turn: turn(9), edge, tell: 'heavy', blow: { ...big(2.4, 2, 3, 3, 'stagger'), guard: 'heavy' } },
    charge: { hold: 1e9 },
    charged: charged(1), charged2: charged(2), charged3: charged(3),
    dash: { turn: turn(10), edge, blow: big(1.6, 1, 2, 2.6, 'stagger') },
    fall: { turn: turn(8), edge, blow: big(2, 2, 3, 2, 'stagger') }, fall1: plunge(1), fall2: plunge(2), fall3: plunge(3),
    // The roll that slipped the blow went a good seven metres: the answer comes all the way back.
    counter: { turn: turn(18), edge, lunge: 9, blow: big(2.4, 2, 4, 3, 'reel') },
    // The end of someone already beaten: nobody comes between.
    finish: { turn: 30, safe: [0, 1e9], edge, tell: 'heavy', blow: { ...blow(7, 5, 20, 3, 'knockdown'), guard: 'no' } },
    riposte: { turn: turn(20), edge, blow: { ...big(3, 2, 10, 3.4, 'reel'), kind: style === 'hammer' ? 'blunt' : 'point' } },
  };
  // The last of the string is its great one.
  a.lights.forEach((d, i) => { const last = i === a.lights.length - 1; out[`light${i + 1}`] = { turn: turn(last ? 10 : 14), edge, blow: last ? blow(d, 1, 2.2, 2.7, 'stagger') : blow(d, 0, 1, 1) }; });
  return out;
}
export const ARM_STYLES = Object.keys(ARMS) as Style[];
export const lightsOf = (style: Style) => ARMS[style].lights.length;

const CLAW = [-0.1, 0.2] as const;
export const HUSK_SHAPES = {
  swipeR: { turn: 2.6, edge: CLAW, tell: 'quick', blow: { damage: 1, force: 3, poise: 30, kind: 'claw', push: 0.8, least: 'stagger' as Reaction } },
  swipeL: { turn: 2.6, edge: CLAW, tell: 'quick', grip: { bone: 'hand_L', shaft: [0, -1, 0] }, blow: { damage: 1, force: 3, poise: 30, kind: 'claw', push: 0.8, least: 'stagger' as Reaction } },
  slam: { turn: 1.8, edge: CLAW, tell: 'heavy', floor: 990, next: 1500, out: 1800, blow: { damage: 2.2, force: 4, poise: 80, kind: 'blunt', push: 1.6, guard: 'heavy', least: 'stagger' as Reaction } },
  lunge: { turn: 1.6, edge: [-0.3, 0.25], tell: 'unguardable', next: 1600, out: 1900, blow: { damage: 1.8, force: 4, poise: 80, kind: 'blunt', push: 1.2, guard: 'no', least: 'stagger' as Reaction } },
  flinchF: {}, flinchB: {}, flinchL: {}, flinchR: {}, staggerF: {}, staggerB: {},
  staggerL: { aside: [[0, 0], [200, -0.602], [400, -0.937], [600, -1.044], [800, -1.054]] },
  staggerR: { aside: [[0, 0], [200, 0.559], [400, 0.874], [600, 0.961], [800, 0.985]] },
  knockF: { clip: 'knockdown' }, rise: {}, daze: { clip: 'kneel', hold: 900 },
} satisfies Record<string, Shape>;
