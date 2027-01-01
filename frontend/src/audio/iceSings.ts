// The wave that never fell sings (world/standingWave.ts). Ice that is under a strain lets go of it somewhere, and the crack's high notes run through the sheet faster than its low ones: from afar it is a
// call that falls, as of some bird of glass, with the hall's own echo after it; and now and then the whole of it groans.
import { getAudioBridge } from './audioBridge.ts';
import { ownVoice } from './voiceMaker.ts';
import { ICE_CALLS } from './voices.ts';

/** From how far off it is heard, metres; from one call to the next, seconds, as it comes out over many. */
export const SINGS_M = 190;
const MEAN_S = 9, LOUD = 0.2;

const calls = ICE_CALLS.map(ownVoice);
/** Asked each frame, `dt` seconds on, with the ice `away` metres off and `side` (-1 to 1) of where the listener looks. */
export function makeIceSings(random = Math.random) {
  let left = 3;
  return (dt: number, away: number, side: number) => {
    if (away > SINGS_M || !(dt > 0) || (left -= dt) > 0) return;
    left = -MEAN_S * Math.log(1 - random() * 0.98);
    const { ctx, busInput } = getAudioBridge(), near = 1 - away / SINGS_M;
    if (!ctx || !busInput || ctx.state !== 'running') return;
    // The first time that it would call has them made.
    const made = calls.map((voice) => voice(ctx)).filter((voice) => voice !== null);
    if (!made.length) { left = 1; return; }
    const from = ctx.createBufferSource(), dull = ctx.createBiquadFilter(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
    from.buffer = made[Math.floor(random() * made.length)]!; from.playbackRate.value = 0.7 + random() * 0.55;
    dull.type = 'lowpass'; dull.frequency.value = 500 + 6500 * near * near;
    gain.gain.value = LOUD * near ** 1.6 * (0.35 + 0.65 * random()); pan.pan.value = Math.max(-0.8, Math.min(0.8, side + (random() - 0.5) * 0.9));
    from.connect(dull).connect(gain).connect(pan).connect(busInput);
    from.start();
    from.onended = () => pan.disconnect();
  };
}
