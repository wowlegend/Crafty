import manifest from './sfxManifest.json';
import bankUrl from './bank.bin?url'; // named by its content, so no cache can answer with another build's bank
import { packedTakes } from './takes.ts';
import type { Bank } from './voicePick.ts';

// recordedVoices.ts: the recorded sound bank (scripts/audio/bake-sfx.py), fetched whole after the player's first gesture and
// put into the live bank sound by sound, over the synth voices. A lazy chunk: boot carries none of it. If the file, or one
// take of it, never arrives or never decodes, the synth voice goes on playing.

/**
 * A take from the sample it starts at. Every take was baked to start on its onset, but an MP3 decoder may put up to about
 * 50 ms of silence in front (Safari ignores the encoder's delay), and a hit that late reads as lag.
 */
export function trimLead(ctx: Pick<BaseAudioContext, 'createBuffer'>, buffer: AudioBuffer, floor = 0.003) {
  const x = buffer.getChannelData(0);
  let i = 0;
  while (i < x.length && Math.abs(x[i]) < floor) i++;
  if (i < buffer.sampleRate * 0.002 || i >= x.length) return buffer;
  const out = ctx.createBuffer(1, x.length - i, buffer.sampleRate);
  out.getChannelData(0).set(x.subarray(i));
  return out;
}

/** A take longer than this many bytes, about 0.6 s, is a cry, a bell or thunder: heard for the first time in a while, it may come a
 *  frame late. The long ones are two thirds of the bank. */
const LONG = 7000;

/** Loads the bank into `sounds`, the live one. Resolves to the number of sounds it put there. */
export async function loadRecordedVoices(ctx: BaseAudioContext, sounds: Bank, { get = fetch } = {}) {
  const res = await get(bankUrl);
  if (!res.ok) return 0;
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength !== manifest.bytes) return 0; // a host's fallback page
  let n = 0;
  await Promise.all(Object.entries(manifest.voices).map(async ([name, takes]) => {
    const made = await packedTakes(takes.length, (i) => ctx.decodeAudioData(bytes.slice(takes[i][0], takes[i][0] + takes[i][1])).then((b) => trimLead(ctx, b), () => null), takes[0][1] < LONG);
    if (!made) return;
    sounds[name] = made;
    n++;
  }));
  return n;
}
