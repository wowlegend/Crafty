import { describe, it, expect } from 'vitest';
import { handOut, sure, CANVAS, type Made, type Programs } from '../../src/render/askAhead.ts';

/** A card that makes a new thing at every call and remembers of what. */
function card() {
  const calls: string[] = [], device: Record<string, (what: object) => object> = {};
  for (const how of ['createShaderModule', 'createBindGroupLayout', 'createPipelineLayout']) device[how] = () => { calls.push(how); return { how }; };
  for (const how of ['createRenderPipelineAsync', 'createComputePipelineAsync']) device[how] = async (what) => { calls.push(how); if ((what as { broken?: boolean }).broken) throw new Error('no such program'); return { of: what }; };
  return { device, calls };
}
const program = (code: string, more = {}): Made => ['createRenderPipelineAsync', {
  label: 'land', layout: { $: ['createPipelineLayout', { bindGroupLayouts: [{ $: ['createBindGroupLayout', { entries: [{ binding: 0, buffer: {} }] }] }] }] },
  vertex: { module: { $: ['createShaderModule', { code }] } }, fragment: { targets: [{ format: CANVAS }] }, ...more,
} as never];
/** What the renderer does: its own parts, in an order and with labels of its own. */
const renderer = (device: Record<string, (what: object) => object>, code: string, format = 'bgra8unorm') => {
  const layout = device.createPipelineLayout!({ bindGroupLayouts: [device.createBindGroupLayout!({ entries: [{ buffer: {}, binding: 0, texture: undefined }] })] });
  return device.createRenderPipelineAsync!({ fragment: { targets: [{ format }] }, vertex: { module: device.createShaderModule!({ code, label: 'x' }) }, layout, label: 'land_25' });
};

describe('programs asked for ahead', () => {
  it('are handed to the renderer when it asks for the same, and built once', async () => {
    const { device, calls } = card(), { ahead, told } = handOut(device, 'bgra8unorm');
    ahead(program('land'));
    const asked = [...calls], got = renderer(device, 'land');
    expect(calls).toEqual(asked);
    expect(await got).toHaveProperty('of');
    expect(told).toEqual({ asked: 1, taken: 1 });
  });

  it('are left alone when the renderer wants another, by its text, its layout or the canvas', () => {
    const { device, calls } = card(), { ahead, told } = handOut(device, 'bgra8unorm');
    ahead(program('land'));
    renderer(device, 'sea');
    renderer(device, 'land', 'rgba8unorm');
    expect(calls.filter((c) => c === 'createRenderPipelineAsync')).toHaveLength(3);
    expect(told.taken).toBe(0);
  });

  it('are never handed to one who only looks the same: two texts or two layouts that are not on the list are two programs', () => {
    const { device, calls } = card();
    handOut(device, 'bgra8unorm');
    const got = [renderer(device, 'sea'), renderer(device, 'sky'), renderer(device, 'sea')];
    expect(got[0]).toBe(got[2]);
    expect(got[0]).not.toBe(got[1]);
    const layout = (binding: number) => device.createPipelineLayout!({ bindGroupLayouts: [device.createBindGroupLayout!({ entries: [{ binding, buffer: {} }] })] });
    const of = (binding: number) => device.createRenderPipelineAsync!({ layout: layout(binding), vertex: { module: device.createShaderModule!({ code: 'x' }) } });
    expect(of(1)).not.toBe(of(2));
    expect(calls.filter((c) => c === 'createRenderPipelineAsync')).toHaveLength(4);
  });

  it('that would not build are asked for again by the renderer, which says what is wrong', async () => {
    const { device, calls } = card(), { ahead } = handOut(device, 'bgra8unorm');
    ahead(program('land', { broken: true }));
    await new Promise((r) => { setTimeout(r, 0); });
    void renderer(device, 'land');
    expect(calls.filter((c) => c === 'createRenderPipelineAsync')).toHaveLength(2);
  });

  it('leave the card as it was once nobody comes for them', () => {
    const { device } = card(), was = device.createShaderModule, { over } = handOut(Object.create(device), 'bgra8unorm');
    over();
    expect(device.createShaderModule).toBe(was);
  });

  it('are the tier\'s own, or while the card is still being timed only those that hold whatever it answers', () => {
    const first = { programs: [], at: { low: [0, 1, 2], med: [0, 1, 3], high: [4, 1] } } as Programs;
    expect(sure(first, 'low', true)).toEqual([0, 1, 2]);
    expect(sure(first, 'low', false)).toEqual([0, 1]);
    expect(sure(first, 'med', false)).toEqual([1]);
  });
});
