import { describe, it, expect } from 'vitest';
import { createStormBed } from './stormBed.js';

/** An AudioParam by the Web Audio rule: a linear ramp runs from the event before it, in time and value, to its own end. */
function param(ctx) {
  let events = [];
  const at = (t) => {
    let v = 0, from = 0;
    for (const e of events) {
      if (e.ramp && t < e.t) return v + (e.v - v) * Math.max(0, (t - from) / (e.t - from));
      if (t < e.t) break;
      v = e.v; from = e.t;
    }
    return v;
  };
  return {
    get value() { return at(ctx.currentTime); },
    setValueAtTime(v, t) { events.push({ v, t }); },
    linearRampToValueAtTime(v, t) { events.push({ v, t, ramp: true }); },
    cancelScheduledValues(t) { events = events.filter((e) => e.t < t); },
  };
}

function fakeCtx() {
  const ctx = { currentTime: 0, sampleRate: 8000, gains: [], stops: [] };
  const node = (extra) => ({ connect(to) { this.to = to; }, ...extra });
  ctx.createGain = () => { const n = node({ gain: param(ctx) }); ctx.gains.push(n); return n; };
  ctx.createBiquadFilter = () => node({ frequency: param(ctx), Q: param(ctx) });
  ctx.createBufferSource = () => node({ start() {}, stop(t) { ctx.stops.push(t); } });
  ctx.createBuffer = (_ch, len) => { const d = new Float32Array(len); return { getChannelData: () => d }; };
  return ctx;
}

describe('createStormBed', () => {
  it('returns null for a nullish ctx', () => {
    expect(createStormBed(null, {})).toBe(null);
  });

  it('the rain comes up over a second and dies away over most of one when the storm clears, never at once', () => {
    const ctx = fakeCtx(), speakers = {};
    const bed = createStormBed(ctx, speakers);
    bed.start();
    const loud = () => ctx.gains.map((n) => n.gain.value);
    expect(ctx.gains.length, 'the rain and the thunder under it').toBe(2);
    for (const n of ctx.gains) expect(n.to.to, 'it plays into the bus it was given, through the roof over the ear').toBe(speakers);
    ctx.currentTime = 5;
    bed.setIntensity(1);
    ctx.currentTime = 5.1;
    for (const g of loud()) expect(g, 'a tenth of a second in, the storm is already loud').toBeLessThan(0.01);
    ctx.currentTime = 10;
    const full = loud();
    for (const g of full) expect(g).toBeGreaterThan(0.03);

    ctx.currentTime = 95; // the weather turns a minute and a half later
    bed.stop();
    ctx.currentTime = 95.05;
    loud().forEach((g, i) => expect(g / full[i], 'share of the storm left 50 ms after it clears').toBeGreaterThan(0.9));
    ctx.currentTime = 95.8;
    for (const g of loud()) expect(g).toBeCloseTo(0, 6);
    expect(ctx.stops.length, 'the noise was left running').toBe(2);
    for (const t of ctx.stops) expect(t, 'the noise was cut before it had faded').toBeGreaterThanOrEqual(95.8);
  });
});
