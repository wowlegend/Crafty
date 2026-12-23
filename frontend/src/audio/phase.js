/**
 * phase.js: turning a frequency over time into a waveform.
 *
 * `Math.sin(2 * Math.PI * f(t) * t)` is not a sweep along `f`: its pitch at `t` is f(t) + t * f'(t), so it sweeps twice as
 * far as `f` says (a boom that sinks from 100 Hz to 20 sinks to 0 and climbs again), and where `f` steps the wave jumps,
 * which is a click. A voice whose pitch moves takes its phase from here, which only ever moves on by one sample's worth.
 */

/**
 * A phase accumulator, in radians, advanced one sample at a time.
 *
 * Returns the phase BEFORE advancing, so the first sample is at phase 0 — a generator that returned the
 * post-advance value would start one sample into the waveform, which is a click of its own at high f.
 *
 * For a harmonic partial, multiply: the phase of k*f is exactly k times the phase of f, since
 * integral(k*f) = k*integral(f). One accumulator therefore serves a fundamental and all its partials.
 *
 * @param {number} sampleRate
 * @returns {(f:number) => number} advance(f) -> phase in radians for THIS sample
 */
export function makePhaseAccumulator(sampleRate) {
  const k = (2 * Math.PI) / sampleRate;
  let phase = 0;
  return function advance(f) {
    const here = phase;
    phase += k * (Number.isFinite(f) ? f : 0);
    return here;
  };
}

/**
 * A band-limited-enough triangle from a phase in RADIANS (the shape makeBindSound draws).
 * Kept here so the voice does not re-derive `t * f` cycles and reintroduce the same error in another form.
 */
export function triangleFromPhase(phase) {
  const cycles = phase / (2 * Math.PI);
  return 2 * Math.abs(2 * (cycles - Math.floor(cycles + 0.5))) - 1;
}

/** A saw from a phase in radians: -1 to 1 over each cycle. */
export function sawFromPhase(phase) {
  const cycles = phase / (2 * Math.PI);
  return 2 * (cycles - Math.floor(cycles + 0.5));
}
