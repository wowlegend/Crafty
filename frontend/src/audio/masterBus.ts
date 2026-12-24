// masterBus.ts: the one way out. Everything meets in one limiter before the speakers, because sounds that each went there alone
// would sum past full scale:
//   world -> input -> air (lowpass, open but under water) -> limiter -> the speakers;  music -> the speakers
// A fight's own sounds enter at `input`, everything else at `world`, the soundtrack at `music`; a heavy blow dips those two
// gains for a blink (audio/fightMixer.ts).
/** Where the mix is cut, Hz: with the head in the air nothing is, under water all but the low end. */
export const AIR_HZ = 20000;
export const UNDER_WATER_HZ = 620;

export function createMasterBus(ctx: BaseAudioContext) {
  const input = ctx.createGain();
  const air = ctx.createBiquadFilter();
  const limiter = ctx.createDynamicsCompressor();
  const t = ctx.currentTime;
  air.type = 'lowpass';
  air.frequency.setValueAtTime(AIR_HZ, t);
  // Close to a brick wall just under full scale: what is no louder than usual passes untouched.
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
