// ear.ts: what the player hears, kept for a film of it: the speakers' own mix, piece by piece with the hour of each on the page's clock.
import { getAudioBridge } from '../../audio/audioBridge.ts';

export interface Heard { at: number; sides: Float32Array[] }
const PIECE = 2048;
const EAR = `registerProcessor('crafty-ear', class extends AudioWorkletProcessor {
  constructor() { super(); this.over = false; this.port.onmessage = () => { this.over = true; }; this.n = 0; this.a = new Float32Array(${PIECE}); this.b = new Float32Array(${PIECE}); }
  process([[a, b]]) {
    if (a) { this.a.set(a, this.n); this.b.set(b ?? a, this.n); } else { this.a.fill(0, this.n, this.n + 128); this.b.fill(0, this.n, this.n + 128); }
    this.n += 128;
    if (this.n === ${PIECE}) { this.port.postMessage([this.a, this.b, currentTime + 128 / sampleRate]); this.n = 0; }
    return !this.over;
  }
});`;
let ready: Promise<void> | null = null, readyFor: AudioContext | null = null;

/** Hears from now till it is `off`; null where nothing sounds. */
export async function openEar(seconds: number) {
  const { ctx, out } = getAudioBridge();
  if (!ctx || ctx.state !== 'running' || !out.length || !ctx.audioWorklet) return null;
  if (readyFor !== ctx) {
    const url = URL.createObjectURL(new Blob([EAR], { type: 'text/javascript' }));
    readyFor = ctx;
    ready = ctx.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
    ready.catch(() => { readyFor = null; });
  }
  await ready;
  const node = new AudioWorkletNode(ctx, 'crafty-ear', { numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit' }), heard: Heard[] = [];
  let ahead = performance.now() / 1000 - ctx.currentTime;
  node.port.onmessage = ({ data: [a, b, till] }: MessageEvent<[Float32Array, Float32Array, number]>) => {
    const now = performance.now() / 1000 - ctx.currentTime; // the sound's clock stands while the tab is hidden, and the page's does not
    if (Math.abs(now - ahead) > 0.1) ahead = now;
    heard.push({ at: till + ahead - PIECE / ctx.sampleRate, sides: [a, b] });
    while (heard[0]!.at < till + ahead - seconds) heard.shift();
  };
  for (const from of out) from.connect(node);
  return { heard, rate: ctx.sampleRate, off() { for (const from of out) from.disconnect(node); node.port.onmessage = null; node.port.postMessage('over'); } };
}
