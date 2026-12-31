// reel.ts: the last seconds of a film, packed. Pure. What came before is let go a whole group at a time, for a film begins with a picture that is whole.
export interface Packed { data: Uint8Array; key: boolean; /** Seconds. */ at: number }
export class Reel {
  readonly seconds: number;
  readonly packed: Packed[] = [];
  constructor(seconds: number) { this.seconds = seconds; }
  /** What was filmed before the drawing stood still is no part of what follows. */
  clear() { this.packed.length = 0; }
  add(p: Packed) {
    this.packed.push(p);
    const whole = this.packed.findLastIndex((q) => q.key && q.at <= p.at - this.seconds);
    if (whole > 0) this.packed.splice(0, whole);
  }
}
/** The part of a picture `w` by `h` that stands upright in its middle, nine to sixteen. */
export function upright(w: number, h: number) {
  const wide = Math.min(w, h * 9 / 16), high = wide * 16 / 9;
  return { x: (w - wide) / 2, y: (h - high) / 2, w: wide, h: high };
}
/** Sound that came in pieces, as one: `from` to `to` in seconds, silence where a piece is missing, and it dies away over the last `fade` that was heard. */
export function joined(pieces: readonly { at: number; sides: readonly Float32Array[] }[], from: number, to: number, rate: number, fade = 0.5): Float32Array[] {
  const n = Math.max(1, Math.round((to - from) * rate)), out = [new Float32Array(n), new Float32Array(n)], soft = Math.round(fade * rate);
  let last = 0;
  for (const { at, sides } of pieces) {
    const start = Math.round((at - from) * rate);
    for (const [k, to_] of out.entries()) {
      const side = sides[k] ?? sides[0]!, skip = Math.max(0, -start), end = Math.min(side.length, n - start);
      if (end <= skip) continue;
      last = Math.max(last, start + end);
      to_.set(side.subarray(skip, end), start + skip);
    }
  }
  for (const side of out) for (let i = Math.max(0, last - soft); i < last; i++) side[i]! *= (last - i) / soft;
  return out;
}
