// Works a TSL node graph out on the CPU, for the handful of node kinds a fog, a blend or a finish is made of. A value is a
// number, or an array of two to four. Constants and uniforms are read live, as three reads them before a draw (one that is
// written each render is written first), a ReferenceNode from its object. Any other node throws, so a formula that grows a term
// this does not know fails loud rather than coming out as something else.
import { ReferenceNode } from 'three/webgpu';

const each = (fn) => (...v) => {
  const wide = v.find(Array.isArray);
  return wide ? wide.map((_, i) => fn(...v.map((x) => (Array.isArray(x) ? x[i] : x)))) : fn(...v);
};
const clamp = (a, lo, hi) => Math.min(hi, Math.max(lo, a));
const MATH = {
  negate: each((a) => -a),
  oneMinus: each((a) => 1 - a),
  exp: each(Math.exp),
  abs: each(Math.abs),
  sin: each(Math.sin),
  pow: each(Math.pow),
  clamp: each(clamp),
  min: each((a, b) => Math.min(a, b)),
  max: each((a, b) => Math.max(a, b)),
  mix: each((a, b, t) => a + (b - a) * t),
  smoothstep: each((e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }),
  dot: (a, b) => a.reduce((s, v, i) => s + v * b[i], 0),
};
const either = each((is, a, b) => (is ? a : b)); // a condition of three picks each channel by itself
const OPS = { '+': each((a, b) => a + b), '-': each((a, b) => a - b), '*': each((a, b) => a * b), '/': each((a, b) => a / b), '>': each((a, b) => a > b), '<': each((a, b) => a < b) };

function read(node) {
  if (node.isUniformNode && node.updateType !== 'none') node.update();
  const v = node.value;
  if (typeof v !== 'number' && !v?.toArray) throw new Error(`a constant that is no number (${v})`);
  return typeof v === 'number' ? v : v.toArray();
}

/** The graph under `node`, worked out; `done` holds what is known already, a node each. */
export function evalNode(node, done = new Map()) {
  if (done.has(node)) return done.get(node);
  const ev = (n) => evalNode(n, done);
  const work = () => {
    if (node instanceof ReferenceNode) {
      const v = node.object?.[node.property];
      if (typeof v !== 'number') throw new Error(`reference ${node.property} is not a number`);
      return v;
    }
    if (node.isConstNode || node.isUniformNode) return read(node);
    if (node.isVarNode) return ev(node.node);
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
    if (node.isSplitNode) {
      const v = ev(node.node), at = [...node.components].map((c) => v['xyzw'.indexOf(c)]);
      return at.length === 1 ? at[0] : at;
    }
    const kind = node.type;
    if (kind === 'ConditionalNode') return either(ev(node.condNode), ev(node.ifNode), ev(node.elseNode));
    if (kind === 'JoinNode') return node.nodes.flatMap(ev);
    if (kind === 'ConvertNode') {
      const v = ev(node.node), n = { float: 1, vec2: 2, vec3: 3, vec4: 4 }[node.convertTo];
      if (!n || (Array.isArray(v) && v.length !== n)) throw new Error(`a ${node.convertTo} of ${v}`);
      return n === 1 || Array.isArray(v) ? v : Array(n).fill(v);
    }
    throw new Error(`cannot evaluate a ${kind}`);
  };
  const v = work();
  done.set(node, v);
  return v;
}
