// camera.ts: films what is drawn, upright, and keeps the last seconds of it. The browser's own encoder does the work beside the game; a frame that it has
// no time for is left out, never waited for.
import { tapFrames } from '../../render/filmTap.ts';
import { openEar } from './ear.ts';
import { Reel, upright } from './reel.ts';

export const WIDE = 720, HIGH = 1280;
/** Longer than this with nothing drawn, and the game stood still: a pause, which draws every two seconds, or another tab. Less is a stumble, and the film goes on. */
const STOOD_S = 1.5;
const FPS = 30, WHOLE_S = 2, SECONDS = 9, CARD_S = 2;
/** The first of them that the browser packs. H.264 goes everywhere; the last is for one that has none. */
const CODECS = ['avc1.4d401f', 'avc1.42e01f', 'avc1.640028', 'vp09.00.31.08'];
const configOf = (codec: string): VideoEncoderConfig => ({ codec, width: WIDE, height: HIGH, framerate: FPS, bitrate: 7_000_000, latencyMode: 'realtime', ...(codec.startsWith('avc') && { avc: { format: 'avc' } }) });
export async function pickCodec(): Promise<string | null> {
  if (typeof VideoEncoder !== 'function' || typeof OffscreenCanvas !== 'function') return null;
  for (const codec of CODECS) if (await VideoEncoder.isConfigSupported(configOf(codec)).then((r) => r.supported, () => false)) return codec;
  return null;
}

/** `over`: what is written on every picture; `card`: the last one, that stands for a moment. */
export async function openCamera(codec: string, over: CanvasImageSource, card: (c: OffscreenCanvasRenderingContext2D) => void) {
  const reel = new Reel(SECONDS), sheet = new OffscreenCanvas(WIDE, HIGH), c = sheet.getContext('2d', { alpha: false })!;
  let config: VideoDecoderConfig | null = null, broke: unknown = null, last = -1, whole = -Infinity, drawnAt = 0, cut = 0;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      config ??= meta?.decoderConfig ?? null;
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      if (chunk.timestamp / 1e6 >= cut - 0.001) reel.add({ data, key: chunk.type === 'key', at: chunk.timestamp / 1e6 });
    },
    error: (why) => { broke = why; tapFrames(null); },
  });
  encoder.configure(configOf(codec));
  const ear = await openEar(SECONDS + WHOLE_S + 1).catch(() => null);
  const pack = (at: number) => {
    const picture = new VideoFrame(sheet, { timestamp: Math.round(at * 1e6) }), key = at - whole >= WHOLE_S;
    if (key) whole = at;
    encoder.encode(picture, { keyFrame: key });
    picture.close();
    last = at;
  };
  // pictures from before it are still on their way out of the encoder when the game stands still
  tapFrames((canvas) => {
    const now = performance.now() / 1000;
    if (now - last < 1 / FPS - 0.004 || encoder.encodeQueueSize > 4 || !canvas.width || !canvas.height) return;
    try {
      if (last >= 0 && now - last > STOOD_S) { cut = now; whole = -Infinity; reel.clear(); }
      const from = upright(canvas.width, canvas.height);
      c.drawImage(canvas, from.x, from.y, from.w, from.h, 0, 0, WIDE, HIGH);
      c.drawImage(over, 0, 0);
      drawnAt = now;
      pack(now);
    } catch (why) { broke = why; tapFrames(null); } // in the game's own frame: it must not fall with it
  });
  /** Some cards hand over black for a canvas (render/snapshot.ts): there is no film in that. */
  const black = () => c.getImageData(WIDE / 2 - 60, HIGH / 2 - 60, 120, 120).data.every((v, i) => i % 4 === 3 || v < 3);
  const off = () => { tapFrames(null); ear?.off(); if (encoder.state !== 'closed') encoder.close(); };
  return {
    broken: () => broke !== null,
    off,
    /** Cut, with the card behind it. Null when nothing came of it. */
    async done(): Promise<Uint8Array | null> {
      tapFrames(null);
      if (!broke && drawnAt && black()) broke = new Error('the card handed over black');
      if (broke || !drawnAt) { console.warn('[film] none', broke); off(); return null; }
      const heard = ear && { heard: [...ear.heard], rate: ear.rate };
      const { cut: together } = await import('./cut.ts');
      card(c);
      const from = performance.now() / 1000 - drawnAt < 0.2 ? performance.now() / 1000 : drawnAt + 1 / FPS;
      for (let k = 0; k < CARD_S * 10; k++) { pack(from + k / 10); if (encoder.encodeQueueSize > 4) await new Promise((r) => { setTimeout(r, 20); }); }
      await encoder.flush();
      off();
      return config && reel.packed.length ? together({ packed: reel.packed, config, till: from + CARD_S, codec: codec.startsWith('avc') ? 'avc' : 'vp9', sound: heard }) : null;
    },
  };
}
