// phase.ts: turning a frequency over time into a waveform.
//
// `Math.sin(2 * Math.PI * f(t) * t)` is not a sweep along `f`: its pitch at `t` is f(t) + t * f'(t), so it sweeps twice as
// far as `f` says (a boom that sinks from 100 Hz to 20 sinks to 0 and climbs again), and where `f` steps the wave jumps,
// which is a click. A voice whose pitch moves takes its phase from here, which only ever moves on by one sample's worth.

/** The phase in radians, starting at 0, moved on one sample at each call. A partial at k times the pitch is at k times the phase. */
export function makePhaseAccumulator(sampleRate: number) {
  const k = (2 * Math.PI) / sampleRate;
  let phase = 0;
  return function advance(f: number) {
    const here = phase;
    phase += k * f;
    return here;
  };
}

/** A triangle from a phase in radians: -1 to 1 over each cycle. */
export function triangleFromPhase(phase: number) {
  const cycles = phase / (2 * Math.PI);
  return 2 * Math.abs(2 * (cycles - Math.floor(cycles + 0.5))) - 1;
}

/** A saw from a phase in radians: -1 to 1 over each cycle. */
export function sawFromPhase(phase: number) {
  const cycles = phase / (2 * Math.PI);
  return 2 * (cycles - Math.floor(cycles + 0.5));
}
