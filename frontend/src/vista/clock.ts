/** How long the card spent on each pass, read back a few frames later. */
/** For a card with no clock: how many times over to do a pass, so that its cost can be told from the whole. */
export const again: Record<string, number> = {};
export type Stamp = (label: string) => GPURenderPassTimestampWrites | undefined;

export class Clock {
  private device: GPUDevice; private set: GPUQuerySet; private resolved: GPUBuffer; private labels: string[] = []; private free: GPUBuffer[] = []; private made = 0;
  private static readonly MOST = 64;
  /** Milliseconds by pass, every frame that has come back. */
  frames: Record<string, number>[] = [];
  constructor(device: GPUDevice) { this.device = device; this.set = device.createQuerySet({ type: 'timestamp', count: Clock.MOST }); this.resolved = device.createBuffer({ size: Clock.MOST * 8, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }); }
  start() { this.labels = []; }
  stamp: Stamp = (label) => { const i = this.labels.length * 2; if (i + 1 >= Clock.MOST) return undefined; this.labels.push(label); return { querySet: this.set, beginningOfPassWriteIndex: i, endOfPassWriteIndex: i + 1 }; };
  /** Last thing into the frame's encoder; the function it answers with is called after the submit. */
  finish(enc: GPUCommandEncoder): () => void {
    const labels = this.labels, bytes = labels.length * 16; if (!bytes) return () => {};
    const back = this.free.pop() ?? (this.made < 6 ? (this.made++, this.device.createBuffer({ size: Clock.MOST * 8, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST })) : null); if (!back) return () => {};
    enc.resolveQuerySet(this.set, 0, labels.length * 2, this.resolved, 0); enc.copyBufferToBuffer(this.resolved, 0, back, 0, bytes);
    return () => { void back.mapAsync(GPUMapMode.READ, 0, bytes).then(() => {
      const t = new BigUint64Array(back.getMappedRange(0, bytes)), f: Record<string, number> = {}; let first = t[0], last = t[0];
      labels.forEach((l, i) => { f[l] = (f[l] ?? 0) + Number(t[i * 2 + 1] - t[i * 2]) / 1e6; if (t[i * 2] < first) first = t[i * 2]; if (t[i * 2 + 1] > last) last = t[i * 2 + 1]; }); f.whole = Number(last - first) / 1e6;
      this.frames.push(f); if (this.frames.length > 240) this.frames.shift(); back.unmap(); this.free.push(back);
    }).catch(() => {}); };
  }
}
