// stormBed.ts — PURE-over-ctx storm ambience (W4). A self-contained looping bed: filtered white-noise
// "rain hiss" + a slow low-freq "thunder rumble" on a sub-band, ramped in/out by intensity. Mirrors
// audio/masterBus.ts testability (pure over a caller-supplied AudioContext + a destination node) so it
// unit-tests with a fake ctx. The WeatherSystem owns the lifecycle; this owns the synthesis. Routes into
// the caller's destination (the master-bus input -> the limiter -> speakers) so it obeys the SFX slider.
import { glide } from './glide.ts';
import { steadyNoise } from './noise.ts';

export function createStormBed(ctx: BaseAudioContext | null | undefined, destination: AudioNode) {
  if (!ctx) return null;
  // What a roof leaves of it (audio/shelter.ts): everything goes through one filter, open under the sky.
  let cut = 20000;
  let active = false;
  let nodes: ReturnType<typeof build> | null = null;

  const build = () => {
    const now = ctx.currentTime || 0;
    const roof = ctx.createBiquadFilter();
    roof.type = 'lowpass'; roof.frequency.setValueAtTime(cut, now); roof.Q.setValueAtTime(0.5, now); roof.connect(destination);
    // rain hiss: looping noise -> bandpass (mid-high) -> gain
    const src = ctx.createBufferSource();
    src.buffer = steadyNoise(ctx, 2.0); src.loop = true;
    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = 'bandpass'; hissFilter.frequency.setValueAtTime(2400, now); hissFilter.Q.setValueAtTime(0.6, now);
    const hissGain = ctx.createGain(); hissGain.gain.setValueAtTime(0, now);
    src.connect(hissFilter); hissFilter.connect(hissGain); hissGain.connect(roof);
    // thunder rumble: a second noise -> lowpass (sub) -> gain, slowly modulated
    const rumbleSrc = ctx.createBufferSource();
    rumbleSrc.buffer = steadyNoise(ctx, 2.0); rumbleSrc.loop = true;
    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass'; rumbleFilter.frequency.setValueAtTime(140, now); rumbleFilter.Q.setValueAtTime(0.4, now);
    const rumbleGain = ctx.createGain(); rumbleGain.gain.setValueAtTime(0, now);
    rumbleSrc.connect(rumbleFilter); rumbleFilter.connect(rumbleGain); rumbleGain.connect(roof);
    src.start(now); rumbleSrc.start(now);
    return { src, hissGain, rumbleSrc, rumbleGain, roof };
  };

  return {
    start() {
      if (active) return;
      nodes = build();
      active = true;
    },
    // intensity 0..1 -> ramp the two beds in (tuned conservative: an UNDER-layer, not a wall of noise). `to`: where the roof over the ear cuts
    // it, Hz; `over`: how long it takes, a front slowly and a door at once.
    setIntensity(level: number, to = 20000, over = 1.2) {
      if (!nodes) return;
      const now = ctx.currentTime || 0;
      const k = Math.max(0, Math.min(1, Number(level) || 0));
      glide(nodes.hissGain.gain, 0.05 * k, now, over);
      glide(nodes.rumbleGain.gain, 0.07 * k, now, over);
      if (Math.abs(to - cut) > cut * 0.04) glide(nodes.roof.frequency, cut = to, now, over);
    },
    stop() {
      if (!nodes) { active = false; return; }
      const now = ctx.currentTime || 0;
      glide(nodes.hissGain.gain, 0, now, 0.8);
      glide(nodes.rumbleGain.gain, 0, now, 0.8);
      try { nodes.src.stop(now + 1.0); nodes.rumbleSrc.stop(now + 1.0); } catch { /* already stopped */ }
      nodes = null; active = false;
    },
    get active() { return active; },
  };
}
