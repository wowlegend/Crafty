// waveDrawn.ts: the wave that never fell as it is drawn on the map of the land, from above: the land's worker, who draws the squares (world/landMap.ts), knows of no wave,
// for whether it stands is the page's own to find out (world/standingWaveHere.ts).
import { CREST, FACE, LAST, TIP, highAt, HIGH, onWaveAt, type Wave } from '../../world/standingWave.ts';

/** Half its sheet's side, metres, and how finely it is drawn. */
export const SHEET_M = 190;
const DOTS = 1.5, STEP = 1.5, UP = 0.25, END = 95;
type Rgb = readonly [number, number, number];
const SEA: Rgb = [30, 104, 148], BACK: Rgb = [34, 142, 160], THIN: Rgb = [136, 226, 220], FOAM: Rgb = [246, 252, 255], DEEP: Rgb = [40, 96, 190], ICE: Rgb = [176, 214, 236];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * Math.min(1, Math.max(0, t))) as unknown as Rgb;
/** What lies on top is drawn last: the ice before it, its hollow face, and over that its back up to the lip. */
const PARTS: readonly (readonly [from: number, to: number, colour: (v: number, streak: number) => Rgb])[] = [
  [FACE, LAST, (v, s) => mix(mix(DEEP, ICE, (v - FACE) / 2.5 + s * 0.3), FOAM, (v - FACE - 3) / 4 + s * 0.45)],
  [TIP, FACE, (v, s) => mix(THIN, DEEP, (v - TIP) / 2 + s * 0.5)],
  [0, TIP, (v, s) => (v < CREST - 1.2 ? mix(mix(SEA, BACK, v / 2), THIN, (v - 2) / 4 + s * 0.35) : mix(THIN, FOAM, (v - CREST + 1.2) / 2 + s * 0.4))],
];

/** It on a sheet of its own with its middle in the middle, or null where the browser gives no more of them. */
export function waveDrawn(w: Wave, sheet: HTMLCanvasElement): HTMLCanvasElement | null {
  sheet.width = sheet.height = SHEET_M * 2 * DOTS;
  const c = sheet.getContext('2d');
  if (!c) return null;
  const at = (a: number, v: number): [number, number] => { const [A, , B] = onWaveAt(a, v); return [(w.fz * A + w.fx * B + SHEET_M) * DOTS, (w.fz * B - w.fx * A + SHEET_M) * DOTS]; };
  for (const [from, to, colour] of PARTS) for (let a = -END; a < END; a += STEP) {
    const low = highAt(a) / HIGH;
    for (let v = from; v < to; v += UP) {
      const streak = Math.sin(a * 0.9 + v * 0.7) * Math.sin(a * 0.37 - v * 0.5 + 2), [r, g, b] = mix(SEA, colour(v, streak), low * 2.6);
      c.fillStyle = `rgb(${r | 0} ${g | 0} ${b | 0})`;
      // It comes up out of the water at its heel, its two ends and the rim of its ice.
      c.globalAlpha = Math.min(1, v * 0.8, low * 2.6 + 0.05, (LAST - v) * 1.4 + 0.1);
      // Each a little larger than it is, or the sea shows between two of them.
      c.beginPath();
      for (const [x, z] of [at(a - 0.2, v), at(a + STEP + 0.2, v), at(a + STEP + 0.2, v + UP * 1.3), at(a - 0.2, v + UP * 1.3)]) c.lineTo(x, z);
      c.fill();
    }
  }
  return sheet;
}
