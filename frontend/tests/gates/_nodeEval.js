// Evaluates a scalar TSL node graph on the CPU, for the handful of node kinds a fog or blend factor is made of: number
// constants, + - * /, the math functions listed in MATH, a ReferenceNode (read live from its object, as three reads it
// before a draw) and one component of a node the caller supplies a value for (`inputs`: node -> { x, y, z }). Any other
// node throws, so a factor that grows a term this cannot read fails loud rather than evaluating to something else.
import { ReferenceNode } from 'three/webgpu';

const MATH = {
  negate: (a) => -a,
  oneMinus: (a) => 1 - a,
  exp: (a) => Math.exp(a),
  abs: (a) => Math.abs(a),
  clamp: (a, lo, hi) => Math.min(hi, Math.max(lo, a)),
  min: (a, b) => Math.min(a, b),
  max: (a, b) => Math.max(a, b),
  mix: (a, b, t) => a + (b - a) * t,
  smoothstep: (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); },
};
const OPS = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b };

export function evalNode(node, inputs = new Map()) {
  const ev = (n) => evalNode(n, inputs);
  if (node.isConstNode) {
    if (typeof node.value !== 'number') throw new Error(`a non-scalar constant (${node.value})`);
    return node.value;
  }
  if (node.isOperatorNode) {
    const op = OPS[node.op];
    if (!op) throw new Error(`operator ${node.op}`);
    return op(ev(node.aNode), ev(node.bNode));
  }
  if (node.isMathNode) {
    const fn = MATH[node.method];
    if (!fn) throw new Error(`math ${node.method}`);
    return fn(...[node.aNode, node.bNode, node.cNode].filter(Boolean).map(ev));
  }
  if (node instanceof ReferenceNode) {
    const v = node.object?.[node.property];
    if (typeof v !== 'number') throw new Error(`reference ${node.property} is not a number`);
    return v;
  }
  if (node.isSplitNode && inputs.has(node.node)) {
    if (node.components.length !== 1) throw new Error(`split .${node.components}`);
    return inputs.get(node.node)[node.components];
  }
  throw new Error(`cannot evaluate a ${node.constructor.name}`);
}
