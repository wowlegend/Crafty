// husk.ts: how a husk fights: big slow arms that say what is coming, stop for a breath, and then come fast.
import type { Move, Path, Track } from '../types.ts';

export const HUSK_READY = Object.freeze({
  right: [-0.43, 0.88, 0.34, 0.1, -0.75, 0.6] as const,
  left: [0.42, 0.98, 0.42, -0.1, -0.6, 0.75] as const,
  hips: [0, -0.09, -0.04, 0, 0.16, 0] as const,
  chest: [0, 0.42, 0] as const,
  feet: { L: [0.16, 0.12, 0.2] as const, R: [-0.17, -0.12, -0.25] as const },
});
const at = (ms: number, k: readonly number[]) => [ms, ...k] as const;
const right = (ms: number) => at(ms, HUSK_READY.right) as unknown as Path[number];
const left = (ms: number) => at(ms, HUSK_READY.left) as unknown as Path[number];
const hips = (ms: number) => at(ms, HUSK_READY.hips);
const chest = (ms: number) => at(ms, HUSK_READY.chest);
const CLAW = [-0.12, 0.2] as const;

const swipeR: Move = {
  id: 'husk.swipeR', clip: 'husk-swipeR', live: [[565, 665]], next: 760, out: 1250, end: 1250, turn: 2.6, edge: CLAW, tell: 'quick',
  step: [[0, 0], [300, -0.12], [540, -0.1], [620, 0.7], [680, 0.82], [1250, 0.82]],
  path: [
    right(0),
    [260, -0.66, 1.62, -0.12, -0.35, 0.86, -0.3],
    [420, -0.7, 1.74, -0.3, -0.35, 0.8, -0.48],
    [545, -0.71, 1.76, -0.33, -0.36, 0.78, -0.5],
    [580, -0.62, 1.68, 0.2, -0.5, 0.5, 0.7],
    [612, -0.2, 1.42, 0.7, 0.05, -0.05, 1],
    [640, 0.22, 1.2, 0.66, 0.75, -0.3, 0.6],
    [668, 0.46, 0.98, 0.4, 0.85, -0.5, 0.05],
    [760, 0.5, 0.78, 0.14, 0.6, -0.76, -0.2],
    [900, 0.42, 0.74, 0.18, 0.5, -0.8, 0],
    right(1250),
  ],
  blow: { damage: 1, force: 2, poise: 30, kind: 'claw', push: 0.7 },
  drawn: {
    hips: [hips(0), [260, -0.05, -0.05, -0.12, -0.4, 0.02, 0], [540, -0.06, -0.06, -0.16, -0.5, 0, 0.04], [620, 0, -0.16, 0.12, 0.2, 0.28, 0], [700, 0.05, -0.2, 0.16, 0.5, 0.34, 0], [900, 0.04, -0.18, 0.1, 0.4, 0.3, 0], hips(1250)],
    chest: [chest(0), [260, -0.75, 0.05, -0.12], [540, -1.0, -0.06, -0.18], [612, -0.1, 0.42, 0.05], [668, 0.8, 0.62, 0.2], [760, 1.0, 0.72, 0.2], [900, 0.8, 0.66, 0.12], chest(1250)],
    left: [left(0), [300, 0.34, 1.14, 0.62, -0.2, 0, 0.95], [545, 0.3, 1.16, 0.64, -0.2, 0.05, 0.95], [640, 0.6, 0.98, -0.1, 0.5, -0.6, 0.1], [900, 0.56, 0.94, 0, 0.4, -0.7, 0.2], left(1250)],
    feet: [[120, 330, 'R', -0.2, -0.3], [540, 640, 'R', -0.18, 0.3], [820, 1060, 'L', 0.16, 0.12], [980, 1180, 'R', -0.17, -0.12]],
  },
};

const flip = (k: readonly number[], which: readonly number[]) => k.map((v, i) => (which.includes(i) ? -v : v));
/** The same move by the other hand. */
export function mirrored(m: Move, id: string, clip: string, ready: { right: readonly number[]; left: readonly number[] }): Move {
  const other = m.drawn!.left as Path;
  const hand = (p: Path) => p.map((k) => flip(k, [1, 4])) as unknown as Path;
  void ready;
  return {
    ...m, id, clip, path: hand(m.path),
    drawn: {
      hips: m.drawn!.hips.map((k) => flip(k, [1, 4, 6])), chest: m.drawn!.chest.map((k) => flip(k, [1, 3])),
      ...(m.drawn!.head && { head: m.drawn!.head.map((k) => flip(k, [1, 3])) }),
      left: hand(other), feet: m.drawn!.feet.map(([a, b, s, x, z]) => [a, b, s === 'L' ? 'R' : 'L', -x, z] as const),
    },
  };
}

const slamSide: Path = [
  [0, -0.43, 0.88, 0.34, 0.1, -0.75, 0.6],
  [420, -0.34, 1.98, 0.02, 0.1, 0.9, -0.2],
  [720, -0.26, 2.1, -0.2, 0.1, 0.72, -0.66],
  [885, -0.26, 2.12, -0.22, 0.1, 0.7, -0.68],
  [920, -0.22, 1.9, 0.42, 0.05, 0.6, 0.8],
  [950, -0.16, 1.25, 0.74, 0.02, -0.4, 0.92],
  [980, -0.14, 0.62, 0.62, 0.02, -0.9, 0.4],
  [1300, -0.15, 0.58, 0.56, 0.02, -0.92, 0.35],
  [1800, -0.43, 0.88, 0.34, 0.1, -0.75, 0.6],
];
/** Both fists, from as high as they go. */
const slam: Move = {
  id: 'husk.slam', clip: 'husk-slam', live: [[905, 985]], floor: 985, next: 1500, out: 1800, end: 1800, turn: 1.8, edge: [-0.15, 0.18], tell: 'heavy',
  step: [[0, 0], [500, -0.15], [880, -0.12], [950, 0.6], [990, 0.7], [1800, 0.7]],
  path: slamSide,
  blow: { damage: 2.2, force: 4, poise: 80, kind: 'blunt', push: 1.6, guard: 'heavy', least: 'stagger' },
  drawn: {
    hips: [hips(0), [420, 0, -0.02, -0.1, 0, -0.06, 0], [885, 0, 0.03, -0.18, 0, -0.2, 0], [950, 0, -0.12, 0.1, 0, 0.3, 0], [985, 0, -0.32, 0.2, 0, 0.55, 0], [1300, 0, -0.32, 0.18, 0, 0.52, 0], hips(1800)],
    chest: [chest(0), [420, 0, -0.1, 0], [885, 0, -0.42, 0], [950, 0, 0.5, 0], [985, 0, 1.1, 0], [1300, 0, 1.08, 0], chest(1800)],
    left: slamSide.map((k) => flip(k, [1, 4])) as unknown as Path,
    feet: [[200, 420, 'R', -0.2, -0.26], [900, 970, 'L', 0.2, 0.36], [1420, 1640, 'R', -0.17, -0.12]],
  },
};

export const HUSK = Object.freeze({ swipeR, swipeL: mirrored(swipeR, 'husk.swipeL', 'husk-swipeL', HUSK_READY), slam });
export type { Track };
