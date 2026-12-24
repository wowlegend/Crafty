// shaderSteps.ts: a new material's shader is written over several frames instead of inside one. three writes it in one go, 30 to 270 ms of a page that
// stands still for each, half of the longest stops of a first visit. It writes in stages, though, and what it has so far is all in its builder: so the
// stages are taken one by one, each while the same thing is being drawn into the same picture, which some materials ask about as they are written.
import { defaultBuildStages, shaderStages } from 'three/webgpu';

/** three's builder of one shader, as far as its own `build` reaches into it. */
export interface Builder {
  context: { position?: { isNode?: boolean } }; flowNodes: Record<string, { build(by: Builder): unknown }[]>; objectSpecific: boolean;
  prebuild(): void; setBuildStage(stage: string | null): void; setShaderStage(stage: string | null): void;
  flowNodeFromShaderStage(stage: string, node: unknown): unknown; flowNode(node: unknown): unknown; buildCode(): void; buildUpdateNodes(): void;
}
interface Written { usedTimes: number }
/** three's list of the shaders it has written, by what they look like. */
export interface Nodes<O extends object> {
  nodeBuilderCache: { get(key: unknown): unknown; has(key: unknown): boolean; set(key: unknown, written: Written): unknown };
  getForRenderCacheKey(o: O): unknown; get(o: O): { nodeBuilderState?: Written };
  _createNodeBuilder(o: O, material: unknown): Builder; _createNodeBuilderState(builder: Builder): Written;
}

/** What three's own NodeBuilder.build does, in the same order, with a rest after each piece of it (shaderSteps.test.ts holds the two together). */
export function* inSteps(builder: Builder) {
  builder.prebuild();
  yield;
  for (const stage of defaultBuildStages as string[]) {
    builder.setBuildStage(stage);
    if (builder.context.position?.isNode) { builder.flowNodeFromShaderStage('vertex', builder.context.position); yield; }
    for (const part of stage === 'analyze' ? ['fragment', 'vertex', 'compute'] : shaderStages as string[]) {
      builder.setShaderStage(part);
      for (const node of builder.flowNodes[part]!) {
        if (stage === 'generate') builder.flowNode(node); else node.build(builder);
        yield;
      }
    }
  }
  builder.setBuildStage(null);
  builder.setShaderStage(null);
  builder.buildCode();
  builder.buildUpdateNodes();
}

/** So many may be half written: what went out of sight before its shader was whole is forgotten. */
const HALF = 8;

/** One renderer's shaders that are being written. */
export class ShaderSteps<O extends { material?: unknown }> {
  private readonly half = new Map<unknown, { o: O; builder: Builder; steps: Iterator<void> }>();

  /** Goes on with the shader of `o` until `enough`, a step at the least. True once it is whole, which is when three finds it in its own list. */
  write(nodes: Nodes<O>, o: O, enough: () => boolean) {
    if (nodes.get(o).nodeBuilderState) return true;
    const key = nodes.getForRenderCacheKey(o);
    if (nodes.nodeBuilderCache.has(key)) { this.half.delete(key); return true; }
    let it = this.half.get(key);
    try {
      if (!it) {
        const builder = nodes._createNodeBuilder(o, o.material);
        this.half.set(key, it = { o, builder, steps: inSteps(builder) });
        if (this.half.size > HALF) this.half.delete(this.half.keys().next().value);
      }
      while (!it.steps.next().done) if (enough()) return false;
      const written = nodes._createNodeBuilderState(it.builder);
      if (!it.builder.objectSpecific) nodes.nodeBuilderCache.set(key, written);
      else { nodes.get(it.o).nodeBuilderState = written; written.usedTimes++; }
      this.half.delete(key);
      return !it.builder.objectSpecific || it.o === o;
    } catch {
      this.half.delete(key);
      return true; // three then writes it in one go, and says what is wrong with it
    }
  }
}
