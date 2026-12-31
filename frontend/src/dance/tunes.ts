// tunes.ts: the band the dances go to: a lute, a flute, a bass, drums and hands, every one of them a few lines of arithmetic, so that a tune is exactly as
// long as its dance and nobody downloads it. A tune is written as bars of steps: a number is a note of its scale (8 is the octave), with ' an octave up and
// , an octave down; . is nothing. A drum's line has one sign a step.
import type { DanceId } from '../game/dances.ts';

type Line = string;
interface Tune {
  /** Rounds of the dance in one round of the tune; steps in a beat; how late every second step is, a share of a step. */
  rounds: number; steps: number; swing?: number;
  /** The first note of its scale, Hz, and the scale, half notes up from it. */
  root: number; scale: readonly number[];
  lute?: Line; flute?: Line; bass?: Line; bell?: Line; buzz?: Line;
  low?: Line; high?: Line; clap?: Line; shake?: Line;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11], MIXO = [0, 2, 4, 5, 7, 9, 10], MINOR = [0, 2, 3, 5, 7, 8, 10], DORIAN = [0, 2, 3, 5, 7, 9, 10], FIVE = [0, 3, 5, 7, 10], BRIGHT = [0, 2, 4, 7, 9];

export const TUNES: Readonly<Record<DanceId, Tune>> = {
  jig: { rounds: 4, steps: 3, root: 293.66, scale: MIXO,
    lute: `1 . 3 5 . 3 6 5 3 5 . .  1 . 3 5 . 8 7 5 4 3 . .  4 . 6 8 . 6 7 . 5 3 . 5  6 5 4 3 4 2 1 . . 1 . .
           8 . 7 6 . 5 6 7 8 5 . .  8 . 7 6 . 5 4 3 2 3 . .  4 . 6 8 . 6 7 . 5 3 . 5  6 5 4 3 4 2 1 . . 1 . .`,
    bass: '1, . . 5, . . 1, . . 5, . .  1, . . 5, . . 7,, . . 7, . .  4, . . 4, . . 1, . . 1, . .  4, . . 5, . . 1, . . 5,, . .',
    low: 'x..x..x..x..', high: '..x..x.xx..x', clap: '...x.....x..', shake: 'x.xx.xx.xx.x' },
  twist: { rounds: 2, steps: 2, swing: 0.28, root: 220, scale: MIXO,
    lute: `3 . 5 6 . 5 3 .  3 . 5 6 . 5 7 .  6 . 6 5 . 3 1 .  4 . 6 8 . 6 4 .  3 . 5 6 . 5 3 .  5 . 5 4 . 2 7, .  1 . 3 5 6 5 8 .`,
    bass: '1, . 3, . 5, . 6, .  8, . 6, . 5, . 3, .  1, . 3, . 5, . 6, .  4, . 6, . 8, . 6, .  1, . 3, . 5, . 6, .  5, . 7, . 4, . 2, .  1, . 5, . 1, . 5,, .',
    low: 'x...x...', high: '..x...xx', clap: '..x...x.', shake: 'x.xxx.xx' },
  hen: { rounds: 2, steps: 4, root: 392, scale: MAJOR,
    flute: `3 3 . 3 . 5 . .  2 2 . 2 . 4 . .  1 1 . 1 . 3 . 5  4 . 2 . 7, . . .   3 3 . 3 . 5 . .  2 2 . 2 . 4 . .  5 . 6 . 7 . 5 .  8 . 8 . 8 . . .`,
    lute: '. . 5, . . . 5, .  . . 5, . . . 5, .',
    bass: '1, . . . 5,, . . .  2, . . . 5,, . . .  1, . . . 3, . . .  4, . . . 5, . . .',
    low: 'x...x...', high: '..x...x.', clap: '............x.x.', shake: 'x.x.x.x.' },
  shuffle: { rounds: 2, steps: 4, root: 220, scale: DORIAN,
    lute: `1 . . 3 . . 4 . 5 . . 4 . 3 . .   1 . . 3 . . 4 . 6 . . 5 . 4 . .   1 . . 3 . . 4 . 5 . 7 . 8 . . .
           8 . . 7 . . 5 . 6 . . 5 . 4 . .   4 . . 3 . . 1 . 3 . . 4 . 5 . .   4 . 3 . 1 . 7, . 1 . . . . . . .`,
    flute: `. . . . . . . . . . . . . . . .   . . . . . . . . . . . . . . . .   . . . . . . . . . . . . . . . .
            5' . . . . . . . 4' . . . . . . .  3' . . . . . 1' . 3' . . . 5' . . .  4' . . . 7 . . . 8 . . . . . . .`,
    bass: '1, . 1, . . 1, . 5, 1, . . 5, . 7, . .   4, . 4, . . 4, . 8, 4, . . 3, . 2, . .',
    low: 'x...x...x...x...', high: '......x.......xx', clap: '....x.......x...', shake: 'x.x.x.x.x.x.x.x.' },
  roof: { rounds: 2, steps: 4, root: 261.63, scale: BRIGHT,
    lute: `1 . 3 . 5 . 3 . 6 . 5 . 3 . . .  1 . 3 . 5 . 6 . 7 . 6 . 5 . . .  8 . 7 . 6 . 5 . 6 . 5 . 3 . . .  2 . 3 . 5 . 3 . 1 . . . 1 . . .`,
    flute: `. . . . . . . . 6 . . . 8 . . .  . . . . . . . . 7 . . . 6 . . .  . . . . . . . . 8 . . . 6 . . .  . . . . 5 . 6 . 8 . . . 8 . . .`,
    bass: '1, . . 1, . . 1, . 5,, . . 5,, . . 6,, .   4, . . 4, . . 4, . 5, . . 5, . 3, . .',
    low: 'x..x..x.x..x..x.', high: '..x...x...x...x.', clap: '....x.......x.xx', shake: 'xxxxxxxxxxxxxxxx' },
  fox: { rounds: 4, steps: 4, root: 146.83, scale: FIVE,
    buzz: '1 . 1 2 . 2 1 .  1 . 1 2 . 1 . .', flute: `. . . . . . . . . . . . . . . .   5' . . 4' . . 3' . 4' . . 3' 1' . . .   . . . . . . . . . . . . . . . .   3' . . 4' . . 5' . 4' . 3' . 1' . . .`,
    low: 'x..x..x.x..xx...', high: '..x.xx....x...xx', clap: '....x..x....x...', shake: 'x.xxx.xxx.xxx.xx', bell: '1 . 1 . . 3 . 3   . 1 . 1 . 3 . .' },
  golem: { rounds: 1, steps: 4, root: 130.81, scale: MINOR,
    bell: `1 . . . 5 . . . 3 . 3 . 1 . . .   1 . . . 5 . . . 6 . 5 . 3 . . .   4 . . . 8 . . . 6 . 6 . 4 . . .   5 . 5 . 4 . 4 . 3 . 2 . 1 . . .
           1 . 1 . . . 5 . 5 . . . 3 . 1 .   8 . 7 . 5 . 3 . 4 . . . 2 . . .   1 . . . 1 . . . 1 . 1 . 1 . . .`,
    bass: '1, . . 1, . . 1, . . . 1, . 3, . . .  1, . . 1, . . 1, . . . 6,, . 7,, . . .',
    low: 'x.......x..x....', high: '....x.......x.x.', clap: '............x...', shake: 'x...x...x...x...' },
  floor: { rounds: 4, steps: 4, root: 196, scale: FIVE,
    lute: `1' . . . . . 5 . 4 . 3 . 1 . . .   1' . . . . . 5 . 7 . 5 . 4 . 3 .   . . 1 . 3 . 4 . 5 . . 4 . 3 1 .   1 . 1 . . . 3 . 1 . . . . . . .`,
    bass: '1,, . . 1, . . 1,, . . 3, . 4, . . 5, .   1,, . . 1, . . 1,, . 4, . . 3, . 1, . .',
    low: 'x..x......xx....', high: '....x..x.x..x...', clap: '....x.......x...', shake: 'xxx.xxx.xxx.xxx.' },
  top: { rounds: 8, steps: 4, root: 293.66, scale: MINOR,
    lute: `1 3 5 3 8 5 3 5   1 3 5 3 7 5 3 2   1 3 5 3 8 5 3 5   4 3 2 3 1 . 1 .   8 7 8 5 6 5 4 5   8 7 8 5 6 5 3 1   4 6 8 6 5 7 9 7   8 5 3 2 1 . 1 .`,
    bass: '1, . . . 5, . . .  1, . . . 7,, . . .  1, . . . 5, . . .  5,, . . . 1, . . .',
    low: 'x...x...', high: '..x...x.', clap: '....x...', shake: 'xxxxxxxx' },
};

const PITCH = /^(\d+)('*)(,*)$/;
const steps = (line: string) => line.trim().split(/\s+/);
function hertz(sign: string, { root, scale }: Tune): number | null {
  const m = PITCH.exec(sign);
  if (!m) return null;
  const n = Number(m[1]) - 1, size = scale.length;
  return root * 2 ** ((scale[n % size]! + 12 * (Math.floor(n / size) + m[2]!.length - m[3]!.length)) / 12);
}

/** Puts `play(t)` into the round from `at` seconds on; what rings past its end is at its beginning again. */
function lay(out: Float32Array, rate: number, at: number, seconds: number, loud: number, play: (t: number) => number) {
  const from = Math.round(at * rate), n = Math.round(seconds * rate);
  for (let i = 0; i < n; i++) out[(from + i) % out.length]! += loud * play(i / rate);
}
/** A string: noise that goes round and round in a line as long as the note, and dulls as it goes. */
function pluck(rate: number, hz: number, bright: number, last: number) {
  const n = Math.max(2, Math.round(rate / hz)), line = new Float32Array(n);
  let low = 0, sum = 0;
  for (let i = 0; i < n; i++) { low += (Math.random() * 2 - 1 - low) * bright; line[i] = low; sum += low; }
  for (let i = 0; i < n; i++) line[i]! -= sum / n;
  let i = 0;
  const keeps = Math.exp(-n / rate / last);
  return () => { const v = line[i]!, next = (i + 1) % n; line[i] = (v + line[next]!) * 0.5 * keeps; i = next; return v; };
}

/** One round of the tune of `id`, `seconds` long. */
export function makeTune(id: DanceId, seconds: number, beats: number, rate: number): Float32Array<ArrayBuffer> {
  const tune = TUNES[id], out = new Float32Array(Math.round(seconds * rate)), all = beats * tune.rounds * tune.steps, step = seconds / all;
  const when = (i: number) => (i + (i % 2 ? tune.swing ?? 0 : 0)) * step;
  const notes = (line: Line | undefined, play: (at: number, hz: number, long: number) => void) => {
    if (!line) return;
    const said = steps(line);
    for (let i = 0; i < all; i++) {
      const hz = hertz(said[i % said.length]!, tune);
      if (hz === null) continue;
      let long = 1;
      while (long < 8 && said[(i + long) % said.length] === '.') long++;
      play(when(i), hz, long * step);
    }
  };
  const hits = (line: Line | undefined, play: (at: number, i: number) => void) => { if (line) for (let i = 0; i < all; i++) if (line[i % line.length] === 'x') play(when(i), i); };
  const noise = () => Math.random() * 2 - 1;
  notes(tune.lute, (at, hz) => { const s = pluck(rate, hz, 0.55, 0.5); lay(out, rate, at, 0.8, 0.5, (t) => s() * Math.min(1, (0.8 - t) * 12)); });
  notes(tune.bass, (at, hz) => { const s = pluck(rate, hz, 0.22, 0.45); lay(out, rate, at, 0.6, 1.25, (t) => s() * Math.min(1, (0.6 - t) * 12)); });
  notes(tune.buzz, (at, hz) => { const s = pluck(rate, hz, 0.9, 0.7); lay(out, rate, at, 0.7, 0.62, (t) => Math.tanh(s() * 3) * 0.5 * (0.6 + 0.4 * Math.sin(t * 19)) * Math.min(1, (0.7 - t) * 12)); });
  notes(tune.flute, (at, hz, long) => {
    const last = Math.min(long * 0.94, 0.9);
    let air = 0;
    lay(out, rate, at, last, 0.2, (t) => { const w = 2 * Math.PI * hz * t + 0.35 * Math.min(1, t * 5) * Math.sin(t * 33); air += (noise() - air) * 0.3; return (Math.sin(w) + 0.32 * Math.sin(2 * w) + 0.1 * Math.sin(3 * w) + air * 0.22) * Math.min(1, t * 45, (last - t) * 28); });
  });
  notes(tune.bell, (at, hz) => lay(out, rate, at, 0.5, 0.2, (t) => { const w = 2 * Math.PI * hz * 2 * t; return (Math.sin(w) + 0.5 * Math.sin(2.76 * w) * Math.exp(-t * 14) + 0.3 * Math.sin(5.4 * w) * Math.exp(-t * 26)) * Math.exp(-t * 7) * Math.min(1, t * 400); }));
  hits(tune.low, (at) => lay(out, rate, at, 0.34, 0.75, (t) => Math.sin(2 * Math.PI * (56 * t + 3.1 * (1 - Math.exp(-t * 34)))) * Math.exp(-t * 11) * Math.min(1, t * 500)));
  hits(tune.high, (at, i) => lay(out, rate, at, 0.16, i % 4 ? 0.24 : 0.34, (t) => (Math.sin(2 * Math.PI * (205 * t + 1.1 * (1 - Math.exp(-t * 60)))) + 0.35 * noise() * Math.exp(-t * 60)) * Math.exp(-t * 24)));
  hits(tune.clap, (at) => { let b = 0, l = 0; lay(out, rate, at, 0.16, 0.62, (t) => { const n = noise(); l += (n - l) * 0.5; b += (l - b) * 0.12; const flam = t < 0.024 ? Math.exp(-(t % 0.012) * 260) : Math.exp(-(t - 0.024) * 34); return (l - b) * flam; }); });
  hits(tune.shake, (at, i) => { let l = 0; lay(out, rate, at, 0.07, i % 2 ? 0.07 : 0.12, (t) => { const n = noise(); l += (n - l) * 0.35; return (n - l) * Math.min(1, t * 120) * Math.exp(-t * 55); }); });
  // As loud as any other, and never past the edge.
  let sum = 0;
  for (const v of out) sum += v * v;
  const gain = 0.17 / Math.max(1e-6, Math.sqrt(sum / out.length));
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i]! * gain * 1.05);
  return out;
}
