// _firstNightSky.js — what beat (e) of tests/e2e/first-night.spec.js counts as a cut in the sky during the dawn rush
// (the task script's N6a: the rush steps the clock 60 units a 1 s tick, and the sky must follow it, not cut; DECISIONS
// 2026-11-01 (W3-A PR C) item 492). Pure, so tests/gates/first-night-sky-gates.test.js drives it on logs whose answer is
// known by construction.
//
// A log is the sky's own clock read every drawn frame: `{ at }` in ms, the time the GAME drew the frame (render/
// Atmosphere.jsx readSkyLight `drawnAt`; the page's own clock was the read's time, and a frame drawn after the read in
// one page tick and before it in the next put two drawn frames' pan into one page frame's time), and `cycle`, the
// fraction of the day the frame was drawn at. A cut is the clock moving further in one frame than the fastest pan, the
// rush's rate over that frame's time (twice it, and 6 units, for the frame's jitter), so a slow page's pan never reads as
// a cut and a cut on a fast page always does. A wrap from the end of a cycle to its start is a step of a few units.

// A frame is one the GAME drew, not one the page's own requestAnimationFrame saw: a paced canvas (render/canvasPace.js,
// FrameCap) draws every few page frames, and read on the page's frames a whole drawn frame's pan landed in one page
// frame's time and read as a cut. An entry that carries the game's frame count (readSkyLight `frame`) and repeats the
// one before it is that same drawn frame read again, and is dropped; the first read of a frame is the nearest to its draw.

/** Each frame's step: its time in seconds, how far the sky's clock moved in units, and the most a pan could move it. */
export function skySteps(log, cycleUnits, rate) {
  const sky = (log || []).filter((f, i, all) => Number.isFinite(f.cycle)
    && !(Number.isFinite(f.frame) && i > 0 && all[i - 1].frame === f.frame));
  return sky.slice(1).map((f, i) => {
    const dt = (f.at - sky[i].at) / 1000;
    let du = (f.cycle - sky[i].cycle) * cycleUnits;
    if (du > cycleUnits / 2) du -= cycleUnits;
    if (du < -cycleUnits / 2) du += cycleUnits;
    return { dt, du, pan: 2 * rate * dt + 6 };
  });
}

/** The first step that is a cut, or null. */
export const firstCut = (steps) => steps.find((s) => Math.abs(s.du) > s.pan) ?? null;

/** The median frame time of `steps`, in seconds (null for none). */
export function medianFrameSec(steps) {
  if (!steps.length) return null;
  const dts = steps.map((s) => s.dt).sort((a, b) => a - b);
  return dts[Math.floor(dts.length / 2)];
}

/**
 * The slowest median frame, in seconds, on which a rush can still be read: the smallest cut the beat must see, one rush
 * tick landed in one frame (`rate` units), still exceeds the pan bound there (rate > 2 * rate * dt + 6), with 0.05 s
 * under that for the frame's jitter. 0.40 s at the rush's 60 units a second.
 */
export const slowestReadableFrameSec = (rate) => (rate - 6) / (2 * rate) - 0.05;
