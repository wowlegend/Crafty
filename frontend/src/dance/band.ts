// band.ts: the tune of the nearest dance, in step with it, as loud as it is near and the player has their music.
import { getAudioBridge } from '../audio/audioBridge.ts';
import { glide } from '../audio/glide.ts';
import { DANCES, type DanceId } from '../game/dances.ts';
import { helper } from '../utils/helpers.ts';
import { TUNES } from './tunes.ts';

/** From how far it is heard, metres; how soon it comes and goes, s; and how far it may slip from the dance before it is begun anew, s. */
export const HEARD_M = 36;
const SOFT_S = 0.25, SLIP_S = 0.09;

export function createBand() {
  const made = new Map<string, AudioBuffer | null>(); // null: it is being made
  let plays: { id: DanceId; ctx: AudioContext; from: AudioBufferSourceNode; gain: GainNode; at: number; long: number } | null = null;
  const tune = (ctx: AudioContext, id: DanceId, round: number): AudioBuffer | null => {
    const key = `${id} ${ctx.sampleRate}`, had = made.get(key);
    if (had !== undefined) return had;
    made.set(key, null);
    const it = helper('tune'), rounds = TUNES[id].rounds;
    it.onerror = () => { made.delete(key); };
    it.onmessage = ({ data }: MessageEvent<Float32Array<ArrayBuffer>>) => { const b = ctx.createBuffer(1, data.length, ctx.sampleRate); b.copyToChannel(data, 0); made.set(key, b); };
    it.postMessage({ id, seconds: (round / 1000) * rounds, beats: DANCES.find((d) => d.id === id)!.beats, rate: ctx.sampleRate });
    return null;
  };
  const stop = () => {
    if (!plays) return;
    const { ctx, from, gain } = plays, now = ctx.currentTime;
    glide(gain.gain, 0, now, SOFT_S);
    from.onended = () => gain.disconnect();
    from.stop(now + SOFT_S + 0.05);
    plays = null;
  };
  return {
    /** A frame: `id` has been danced for `ms` here, a round of it takes `round` ms; `loud` 0 to 1. Returns whether it sounds. */
    play(id: DanceId, ms: number, round: number, loud: number): boolean {
      const { ctx, out } = getAudioBridge(), to = out[1];
      if (!ctx || !to || ctx.state !== 'running' || loud <= 0) { stop(); return false; }
      const buffer = tune(ctx, id, round);
      if (!buffer) { if (plays?.id !== id) stop(); return false; }
      const now = ctx.currentTime, at = (ms / 1000) % buffer.duration;
      if (plays) {
        const slip = Math.abs((((now - plays.at) - at) % plays.long + plays.long * 1.5) % plays.long - plays.long / 2);
        if (plays.id !== id || slip > SLIP_S) stop();
      }
      if (!plays) {
        const from = ctx.createBufferSource(), gain = ctx.createGain();
        from.buffer = buffer; from.loop = true; gain.gain.value = 0;
        from.connect(gain).connect(to);
        from.start(now, at);
        plays = { id, ctx, from, gain, at: now - at, long: buffer.duration };
      }
      glide(plays.gain.gain, loud, now, SOFT_S);
      return true;
    },
    stop,
  };
}
