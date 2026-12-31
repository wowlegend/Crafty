import { describe, it, expect } from 'vitest';
import { handOut, listFor, CANVAS, type Made, type Programs } from '../../src/render/askAhead.ts';
import { halfLine } from '../../src/render/halfNumbers.ts';

/** A card that makes a new thing at every call and remembers of what. */
function card() {
  const calls: string[] = [], device: Record<string, (what: object) => object> = {};
  for (const how of ['createShaderModule', 'createBindGroupLayout', 'createPipelineLayout']) device[how] = () => { calls.push(how); return { how }; };
  for (const how of ['createRenderPipelineAsync', 'createComputePipelineAsync']) device[how] = async (what) => { calls.push(how); if ((what as { broken?: boolean }).broken) throw new Error('no such program'); return { of: what }; };
  device.createRenderPipeline = (what) => { calls.push('createRenderPipeline'); return { of: what }; };
  return { device, calls };
}
/** The only one of a list, its text all of the lines but the first. */
const program = (code: string, more = {}): [Programs, number] => [{ soon: 0, lines: ['//', ...code.split(' ')], at: { low: [], med: [], high: [] }, programs: [['createRenderPipelineAsync', {
  label: 'land', layout: { $: ['createPipelineLayout', { bindGroupLayouts: [{ $: ['createBindGroupLayout', { entries: [{ binding: 0, buffer: {} }] }] }] }] },
  vertex: { module: { $: ['createShaderModule', { code: [1, code.split(' ').length] }] } }, fragment: { targets: [{ format: CANVAS }] }, ...more,
} as never] as Made] }, 0];
/** What the renderer does: its own parts, in an order and with labels of its own. */
const renderer = (device: Record<string, (what: object) => object>, code: string, format = 'bgra8unorm', how = 'createRenderPipelineAsync') => {
  const layout = device.createPipelineLayout!({ bindGroupLayouts: [device.createBindGroupLayout!({ entries: [{ buffer: {}, binding: 0, texture: undefined }] })] });
  return device[how]!({ fragment: { targets: [{ format }] }, vertex: { module: device.createShaderModule!({ code, label: 'x' }) }, layout, label: 'land_25' });
};

describe('programs asked for ahead', () => {
  it('reckon in sixteen bits only on a card that can', () => {
    for (const can of [true, false]) {
      const { device } = card(), texts: string[] = [], make = device.createShaderModule!;
      device.createShaderModule = (what) => { texts.push((what as { code: string }).code); return make(what); };
      const [list, i] = program('x');
      list.lines = ['//', halfLine(true)];
      handOut(Object.assign(device, { features: new Set(can ? ['shader-f16'] : []) }) as object, 'bgra8unorm').ahead(list, i);
      expect(texts).toEqual([halfLine(can)]);
    }
  });

  it('are handed to the renderer when it asks for the same, and built once', async () => {
    const { device, calls } = card(), { ahead, told } = handOut(device, 'bgra8unorm');
    ahead(...program('land hills'));
    const asked = [...calls], got = renderer(device, 'land\nhills');
    expect(calls).toEqual(asked);
    expect(await got).toHaveProperty('of');
    expect(told).toEqual({ asked: 1, taken: 1 });
  });

  it('are there for what is asked for on the spot, once they are built, and hold nobody up before', async () => {
    const { device, calls } = card(), { ahead, told } = handOut(device, 'bgra8unorm'), spot = () => renderer(device, 'land\nhills', 'bgra8unorm', 'createRenderPipeline');
    const built = ahead(...program('land hills'));
    spot();
    expect(calls.at(-1)).toBe('createRenderPipeline');
    expect(told.taken).toBe(0);
    const there = await built;
    expect(spot()).toBe(there);
    expect(calls.filter((c) => c === 'createRenderPipeline')).toHaveLength(1);
    expect(told.taken).toBe(1);
  });

  it('are left alone when the renderer wants another, by its text, its layout or the canvas', () => {
    const { device, calls } = card(), { ahead, told } = handOut(device, 'bgra8unorm');
    ahead(...program('land hills'));
    renderer(device, 'sea');
    renderer(device, 'land\nhills', 'rgba8unorm');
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
    ahead(...program('land hills', { broken: true }));
    await new Promise((r) => { setTimeout(r, 0); });
    void renderer(device, 'land\nhills');
    expect(calls.filter((c) => c === 'createRenderPipelineAsync')).toHaveLength(2);
  });

  it('leave the card as it was once nobody comes for them', () => {
    const { device } = card(), was = device.createShaderModule, { over } = handOut(Object.create(device), 'bgra8unorm');
    over();
    expect(device.createShaderModule).toBe(was);
  });
});

describe('the list a player gets', () => {
  const at = { low: [1], med: [2], high: [3], 'high mouse': [4], 'med mouse': [] };
  it('is a laptop its own, whose land and meadow are other programs than a phone\'s', () => {
    expect(listFor(at, 'high', false)).toEqual([4]);
    expect(listFor(at, 'high', true)).toEqual([3]);
  });
  it('is the other kind\'s where the build could not write it or writes none', () => {
    expect(listFor(at, 'med', false)).toEqual([2]);
    expect(listFor(at, 'low', false)).toEqual([1]);
    expect(listFor({ ...at, high: [] }, 'high', true)).toEqual([4]);
  });
});
