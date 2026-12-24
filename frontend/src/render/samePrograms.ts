// samePrograms.ts: the first picture's programs come out letter for letter the same on every visit and in every browser, so that the page can
// ask the card for them from a list, before the game that writes them is here (render/askAhead.ts).
import { NodeBuilder, type WebGPURenderer } from 'three/webgpu';

/** PURE. A number as the card keeps it, 32 bits, in nine digits, which say it exactly: two browsers' sines differ in the sixteenth. */
export const asKept = (v: number) => (Number.isFinite(v) ? Number(Math.fround(v).toPrecision(9)) : v);

interface Uniform { nodeUniform: { node: { id: number; name?: string } } }
/** PURE. What every material of a frame shares, in one order: three goes by when each was made, and the camera's own, the ones with a name,
 *  are made as the first material that reads them is. */
export function inOneOrder(uniforms: Uniform[]) {
  const name = (u: Uniform) => u.nodeUniform.node.name || '';
  return uniforms.sort((a, b) => (name(a) && name(b) ? (name(a) < name(b) ? -1 : 1) : name(a) ? -1 : name(b) ? 1 : a.nodeUniform.node.id - b.nodeUniform.node.id));
}

/** PURE. The functions three names by a count of all that the page has made, counted within the program instead. */
export function countedAnew(code: string) {
  const met = new Map<string, number>();
  return code.replace(/\bfn(\d+)\b/g, (_, n: string) => { if (!met.has(n)) met.set(n, met.size); return `fn${met.get(n)}`; });
}

/** PURE. What three keeps for the whole program, a hundred values and more, becomes the main function's own, but for what another function reads too.
 *  A Mac hands the first kind from function to function by pointers, and takes a twelfth longer to build the program. */
export function ownVars(code: string) {
  const main = /^@(?:vertex|fragment)\s+fn main/m.exec(code)?.index;
  if (main === undefined) return code;
  const own: string[] = [], before = code.slice(0, main), fns = before.slice(before.search(/^\s*fn /m) >>> 0);
  const rest = before.replace(/^[ \t]*var<private> (\w+)( : [^;]+;)/gm, (all, name: string, type: string) => {
    if (new RegExp(`\\b${name}\\b`).test(fns)) return all;
    own.push(`\tvar ${name}${type}`);
    return '';
  });
  const at = code.indexOf('{', main) + 1;
  return `${rest}${code.slice(main, at)}\n${own.join('\n')}${code.slice(at)}`;
}

let rounded = false;
export function installSamePrograms(renderer: WebGPURenderer) {
  if (!rounded) {
    rounded = true;
    const P = NodeBuilder.prototype as unknown as { generateConst(type: string, value?: unknown): string }, real = P.generateConst;
    P.generateConst = function generateConst(type, value) {
      if (typeof value === 'number' && type === 'float') return real.call(this, type, asKept(value));
      const color = type === 'color' ? (value as { r: number; g: number; b: number } | null | undefined) : null;
      return real.call(this, type, color ? { r: asKept(color.r), g: asKept(color.g), b: asKept(color.b) } : value);
    };
  }
  interface Builder { vertexShader: string | null; fragmentShader: string | null; computeShader: string | null; buildCode(): void }
  const backend = renderer.backend as unknown as { createNodeBuilder(...of: unknown[]): Builder }, begin = backend.createNodeBuilder;
  backend.createNodeBuilder = function createNodeBuilder(...of) {
    const builder = begin.apply(this, of), write = builder.buildCode;
    builder.buildCode = function buildCode() {
      write.call(this);
      for (const k of ['vertexShader', 'fragmentShader', 'computeShader'] as const) if (this[k]) this[k] = ownVars(countedAnew(this[k]));
    };
    return builder;
  };
  type Group = { bindings: { isNodeUniformsGroup?: boolean; uniforms: Uniform[] }[] };
  const bindings = (renderer as unknown as { _bindings: { getSharedBindGroup(group: Group, ...of: unknown[]): unknown } })._bindings, shared = bindings.getSharedBindGroup;
  bindings.getSharedBindGroup = function getSharedBindGroup(group, ...of) {
    // three sorts them itself in there: for this once by the order above.
    const lists = group.bindings.filter((b) => b.isNodeUniformsGroup).map((b) => b.uniforms);
    for (const list of lists) { inOneOrder(list); list.sort = () => list; }
    try { return shared.call(this, group, ...of); } finally { for (const list of lists) delete (list as { sort?: unknown }).sort; }
  };
}
