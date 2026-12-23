import { describe, expect, it } from 'vitest';
import { FLOAT_DEPTH, divesNow, isDiving, isSwimming, openWaterVelocity } from './swim.ts';

/** Swim for `seconds` over a face that moves; what is measured is how deep the feet hang. */
function swim(face, { seconds = 8, gaze = 0, dt = 1 / 60, feet = face(0) - FLOAT_DEPTH, vy = 0 } = {}) {
  let was = NaN, dives = false;
  const deep = [];
  for (let t = 0; t < seconds; t += dt) {
    const f = face(t);
    expect(isSwimming(feet, f, false, t > 0), `held at ${t.toFixed(2)} s`).toBe(true);
    dives = divesNow(dives, feet, f, gaze);
    vy = openWaterVelocity(vy, feet, f, false, gaze, dt, Number.isNaN(was) ? 0 : (f - was) / dt, dives);
    was = f;
    feet += vy * dt;
    deep.push(f - feet);
  }
  return deep;
}

describe('a body in the water', () => {
  // Half a metre of wave, met at swimming speed.
  const waves = (t) => 28 + 0.5 * Math.sin(t * 4.5);

  it('rides the waves: never thrown off a crest, never under in a trough', () => {
    for (const gaze of [0, -0.2]) for (const d of swim(waves, { gaze })) expect(Math.abs(d - FLOAT_DEPTH), `gaze ${gaze}`).toBeLessThan(0.2);
  });

  it('comes up again after a fall into the sea, though its player looks a little down', () => {
    const deep = swim(() => 28, { feet: 24, gaze: -0.3, seconds: 4 });
    expect(deep.at(-1)).toBeCloseTo(FLOAT_DEPTH, 1);
  });

  it('goes under when its player looks down to do so, stays there, and floats up when they stop', () => {
    const down = swim(() => 28, { gaze: -0.7, seconds: 2 });
    expect(isDiving(28 - down.at(-1), 28)).toBe(true);
    expect(divesNow(true, 25, 28, -0.2)).toBe(true);
    expect(openWaterVelocity(0, 25, 28, false, 0, 10, 0, true)).toBeGreaterThan(1);
  });
});
