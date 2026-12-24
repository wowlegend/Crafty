import { describe, it, expect } from 'vitest';
import { gpuSpeed } from '../../src/render/deviceTest.ts';

/** A card and a page made of numbers: a draw takes its work over the card's speed, the trip there and back 2 to 3 ms, and in `busy` of the
 *  answers the page is not there to hear it for 10 to 200 ms more. The clock counts whole milliseconds, as Safari's does. */
function page(speed: number, { busy = 0, seed = 1, lost = false } = {}) {
  let t = 0.37, draws = 0;
  const dice = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pass = { setPipeline() {}, setBindGroup() {}, draw() { draws++; }, end() {} };
  const device = {
    lost: lost ? Promise.resolve({}) : new Promise(() => {}), destroy() {},
    createShaderModule: () => ({}), createRenderPipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }),
    createTexture: () => ({ createView: () => ({}) }), createBindGroup: () => ({}), createSampler: () => ({}),
    createCommandEncoder: () => ({ beginRenderPass: () => pass, finish: () => ({}) }),
    queue: { writeTexture() {}, submit() {}, async onSubmittedWorkDone() {
      t += lost ? 0.01 : 2 + dice() + (draws * 6.291456) / speed + (dice() < busy ? 10 + dice() * 190 : 0);
      draws = 0;
    } },
  };
  return { gpu: { requestAdapter: async () => ({ info: {}, requestDevice: async () => device }) } as unknown as GPU, now: () => Math.floor(t), took: () => t };
}
/** Read over true speed, for sixty pages; null where the test was not sure. */
async function readings(speed: number, busy: number) {
  const all: (number | null)[] = [], took: number[] = [];
  for (let seed = 1; seed <= 60; seed++) {
    const p = page(speed, { busy, seed: seed * 7919 }), read = await gpuSpeed(p.gpu, p.now);
    all.push(read && read / speed);
    took.push(p.took());
  }
  return { sure: all.filter((r) => r !== null), took };
}

describe('how fast the card is', () => {
  it.each([1.5, 60])('is told on a quiet page in an eighth of a second (a card of %s)', async (speed) => {
    const { sure, took } = await readings(speed, 0);
    expect(sure).toHaveLength(60);
    expect(Math.min(...sure)).toBeGreaterThan(0.8);
    expect(Math.max(...sure)).toBeLessThan(1.2);
    expect(Math.max(...took)).toBeLessThan(160);
  });

  it.each([1.5, 60])('is told right by a page that keeps being called away, or not at all (a card of %s)', async (speed) => {
    const { sure, took } = await readings(speed, 0.2);
    expect(sure.length).toBeGreaterThan(40);
    expect(Math.min(...sure)).toBeGreaterThan(0.8);
    expect(Math.max(...sure)).toBeLessThan(1.2);
    expect(Math.max(...took)).toBeLessThan(750);
  });

  it('is not told by a card that was lost', async () => {
    const p = page(60, { lost: true });
    expect(await gpuSpeed(p.gpu, p.now)).toBeNull();
  });
});
