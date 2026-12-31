// cut.ts: the film put together: pictures that are packed already, and the sound packed here, in one file that every phone and every site plays.
// Fetched when there is one to make.
import { AudioBufferSource, BufferTarget, EncodedPacket, EncodedVideoPacketSource, getFirstEncodableAudioCodec, Mp4OutputFormat, Output } from 'mediabunny';
import { joined, type Packed } from './reel.ts';
import type { Heard } from './ear.ts';

export async function cut({ packed, config, till, codec, sound }: { packed: readonly Packed[]; config: VideoDecoderConfig; till: number; codec: 'avc' | 'vp9'; sound: { heard: readonly Heard[]; rate: number } | null }): Promise<Uint8Array> {
  const from = packed[0]!.at, target = new BufferTarget(), film = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const pictures = new EncodedVideoPacketSource(codec), speaks = sound?.heard.length ? await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: sound.rate }) : null;
  film.addVideoTrack(pictures, { frameRate: 30 });
  const voice = speaks && new AudioBufferSource({ codec: speaks, bitrate: 160_000 });
  if (voice) film.addAudioTrack(voice);
  await film.start();
  if (voice) {
    const sides = joined(sound!.heard, from, till, sound!.rate), whole = new AudioBuffer({ length: sides[0]!.length, numberOfChannels: 2, sampleRate: sound!.rate });
    for (const [k, side] of sides.entries()) whole.copyToChannel(side as Float32Array<ArrayBuffer>, k);
    await voice.add(whole);
    voice.close();
  }
  for (const [i, p] of packed.entries()) await pictures.add(new EncodedPacket(p.data, p.key ? 'key' : 'delta', p.at - from, (packed[i + 1]?.at ?? till) - p.at), i ? undefined : { decoderConfig: config });
  pictures.close();
  await film.finalize();
  return new Uint8Array(target.buffer!);
}
