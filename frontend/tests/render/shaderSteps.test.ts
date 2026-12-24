import { describe, it, expect } from 'vitest';
import { NodeBuilder } from 'three/webgpu';
import { ShaderSteps, inSteps, type Builder, type Nodes } from '../../src/render/shaderSteps.ts';

/** A builder that only says what is asked of it, in order. */
function builder(says: string[], objectSpecific = false) {
  const node = (name: string) => ({ build: () => { says.push(`${name} built`); } });
  return {
    context: { position: { isNode: true } }, objectSpecific, flowNodes: { vertex: [node('v')], fragment: [node('f'), node('g')], compute: [] },
    prebuild: () => says.push('prebuild'), setBuildStage: (s: string | null) => says.push(`stage ${s}`), setShaderStage: (s: string | null) => says.push(`part ${s}`),
    flowNodeFromShaderStage: (s: string) => says.push(`position in ${s}`), flowNode: () => says.push('flow'), buildCode: () => says.push('code'), buildUpdateNodes: () => says.push('updates'),
  } as unknown as Builder;
}
interface Thing { name: string; look: string; material?: unknown }
function three(objectSpecific = false) {
  const kept = new Map<Thing, { nodeBuilderState?: { usedTimes: number } }>(), said: string[] = [];
  let begun = 0;
  const nodes = {
    nodeBuilderCache: new Map(), getForRenderCacheKey: (o: Thing) => o.look, get: (o: Thing) => kept.get(o) ?? kept.set(o, {}).get(o)!,
    _createNodeBuilder: () => { begun++; return builder(said, objectSpecific); }, _createNodeBuilderState: () => ({ usedTimes: 0 }),
  } as unknown as Nodes<Thing>;
  return { nodes, said, begun: () => begun };
}

describe('a shader written in steps', () => {
  it('is asked for everything three asks for in one go, in the same order', () => {
    const own: string[] = [], ours: string[] = [];
    (NodeBuilder.prototype as unknown as { build(this: Builder): void }).build.call(builder(own));
    for (const _ of inSteps(builder(ours)));
    expect(ours).toEqual(own);
  });

  it('takes one step a frame when a frame has no more to give, and is whole for all that look alike', () => {
    const { nodes, begun } = three(), steps = new ShaderSteps<Thing>(), a = { name: 'a', look: 'rock' }, b = { name: 'b', look: 'rock' };
    let frames = 1;
    while (!steps.write(nodes, frames % 2 ? a : b, () => true)) frames++;
    expect(frames).toBeGreaterThan(8);
    expect(nodes.nodeBuilderCache.has('rock')).toBe(true);
    expect(steps.write(nodes, b, () => true)).toBe(true);
    expect(begun()).toBe(1);
  });

  it('belongs to one thing alone where three says so', () => {
    const { nodes } = three(true), steps = new ShaderSteps<Thing>(), a = { name: 'a', look: 'rock' }, b = { name: 'b', look: 'rock' };
    expect(steps.write(nodes, a, () => false)).toBe(true);
    expect(nodes.get(a).nodeBuilderState).toBeDefined();
    expect(nodes.nodeBuilderCache.has('rock')).toBe(false);
    expect(nodes.get(b).nodeBuilderState).toBeUndefined();
  });

  it('is left to three when it goes wrong', () => {
    const { nodes } = three();
    nodes._createNodeBuilder = () => { throw new Error('no such light'); };
    expect(new ShaderSteps<Thing>().write(nodes, { name: 'a', look: 'rock' }, () => false)).toBe(true);
    expect(nodes.nodeBuilderCache.has('rock')).toBe(false);
  });
});
