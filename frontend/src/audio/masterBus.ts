// SFX overhaul: a single MASTER BUS so the whole mix (music pad/arp + every SFX) routes through ONE limiter
// before the speakers, instead of each voice connecting straight to ctx.destination -- which lets peaks SUM
// and clip when many sounds fire at once (no global headroom point today). Signature:
//   input (GainNode) -> air (lowpass, open but under water) -> limiter (DynamicsCompressor, brickwall-ish) -> ctx.destination
// Pure over a caller-supplied AudioContext (mirrors audio/synthVoices.js) -> unit-testable with a fake ctx.
// A fight's own sounds enter at `input`; everything else enters at `world`, and the soundtrack at `music`, which are the two
// gains a heavy blow dips for a blink (audio/fightMixer.ts). The soundtrack stays beside the limiter, not through it.
// Returns null for a nullish ctx. The caller (SoundManager) creates it once on the shared ctx and routes
// every voice's final node into `world`.
/** Where the mix is cut, Hz: with the head in the air nothing is, under water all but the low end. */
export const AIR_HZ = 20000;
export const UNDER_WATER_HZ = 620;

export function createMasterBus(ctx: BaseAudioContext | null | undefined) {
  if (!ctx) return null;
  const input = ctx.createGain();
  const air = ctx.createBiquadFilter();
  const limiter = ctx.createDynamicsCompressor();
  const t = ctx.currentTime || 0;
  air.type = 'lowpass';
  air.frequency.setValueAtTime(AIR_HZ, t);
  // Brickwall-ish limiter: catch peaks just below 0 dBFS, hard knee, high ratio, fast attack, musical release.
  // Stops the summed mix from clipping while leaving normal levels untouched.
  limiter.threshold.setValueAtTime(-3, t);
  limiter.knee.setValueAtTime(0, t);
  limiter.ratio.setValueAtTime(20, t);
  limiter.attack.setValueAtTime(0.003, t);
  limiter.release.setValueAtTime(0.25, t);
  input.connect(air);
  air.connect(limiter);
  limiter.connect(ctx.destination);
  const world = ctx.createGain();
  world.connect(input);
  const music = ctx.createGain();
  music.connect(ctx.destination);
  return { input, world, music, air, limiter };
}
