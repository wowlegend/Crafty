// heap.mjs: what the page's own memory is made of, from Chrome's snapshot of it: the large pieces, each under the way that leads to it, and the small ones by
// their kind. The long run prints it when the page holds too much (legs/haul.js): "453 MB, and 450 is as much as it may" took an hour to read without it.

/** Reads the snapshot as it comes: two long lists of numbers and one of words, where the whole would be too long for one string. */
export class Snapshot {
  nodes = new Float64Array(0); edges = new Float64Array(0); strings = []; meta = null;
  #part = 'head'; #text = ''; #into = this.nodes; #n = 0; #word = 0; #open = false; #words = [];
  take(chunk) {
    for (let i = 0; i < chunk.length;) {
      if (this.#part === 'strings') { this.#words.push(chunk.slice(i)); return; }
      if (this.#part === 'numbers') {
        for (; i < chunk.length; i++) {
          const c = chunk.charCodeAt(i);
          if (c >= 48 && c <= 57) { this.#word = this.#word * 10 + c - 48; this.#open = true; continue; }
          if (this.#open) { this.#into[this.#n++] = this.#word; this.#word = 0; this.#open = false; }
          if (c === 93) { this.#part = 'between'; i += 1; break; }
        }
        continue;
      }
      this.#text += chunk.slice(i);
      const key = ['"nodes":[', '"edges":[', '"strings":['].find((k) => this.#text.includes(k));
      if (!key) return;
      const at = this.#text.indexOf(key);
      if (key === '"nodes":[') {
        this.meta = JSON.parse(`${this.#text.slice(0, at).trim().replace(/,$/, '')}}`).snapshot;
        this.#into = this.nodes = new Float64Array(this.meta.node_count * this.meta.meta.node_fields.length);
      } else if (key === '"edges":[') this.#into = this.edges = new Float64Array(this.meta.edge_count * this.meta.meta.edge_fields.length);
      chunk = this.#text.slice(at + key.length); i = 0;
      this.#text = ''; this.#n = 0;
      this.#part = key === '"strings":[' ? 'strings' : 'numbers';
    }
  }
  end() { const text = `[${this.#words.join('')}`; this.strings = JSON.parse(text.slice(0, text.lastIndexOf(']') + 1)); this.#words = []; return this; }
}

const MB = (n) => (n / 1048576).toFixed(1), LARGE = 24 * 1024;
/** PURE. In lines. */
export function makeup({ meta, nodes, edges, strings }, top = 45) {
  const { node_fields: nf, edge_fields: ef, node_types: [types], edge_types: [kinds] } = meta.meta, N = nf.length, E = ef.length;
  const [T, NAME, SIZE, COUNT] = ['type', 'name', 'self_size', 'edge_count'].map((f) => nf.indexOf(f)), [KIND, WORD, TO] = ['type', 'name_or_index', 'to_node'].map((f) => ef.indexOf(f));
  const count = nodes.length / N, first = new Uint32Array(count + 1), kindOf = (e) => kinds[edges[e * E + KIND]], word = (e) => strings[edges[e * E + WORD]], nameOf = (k) => strings[nodes[k * N + NAME]], typeOf = (k) => types[nodes[k * N + T]];
  for (let k = 0; k < count; k++) first[k + 1] = first[k] + nodes[k * N + COUNT];
  // The shortest way to each thing. A table that remembers a thing only while somebody else holds it, and the tools' own hand on it, say nothing: they come last.
  const from = new Int32Array(count).fill(-1), by = new Int32Array(count), line = new Uint32Array(count), shy = new Map();
  const isShy = (e) => { if (!/^(internal|hidden)$/.test(kindOf(e))) return false; const v = edges[e * E + WORD]; if (!shy.has(v)) shy.set(v, /part of key|DevTools/.test(strings[v] ?? '')); return shy.get(v); };
  let tail = 1;
  from[0] = 0;
  for (const late of [false, true]) for (let head = 0; head < tail; head++) {
    const k = line[head];
    for (let e = first[k]; e < first[k + 1]; e++) {
      const to = edges[e * E + TO] / N;
      if (from[to] >= 0 || kindOf(e) === 'weak' || (!late && isShy(e))) continue;
      from[to] = k; by[to] = e; line[tail++] = to;
    }
  }
  /** What a thing calls itself: a mesh, a shape, a picture. */
  const calls = (k) => { for (let e = first[k]; e < first[k + 1]; e++) if (kindOf(e) === 'property' && word(e) === 'name') { const to = edges[e * E + TO] / N; return typeOf(to) === 'string' ? nameOf(to).slice(0, 40) : ''; } return ''; };
  const way = (k) => {
    const steps = [];
    for (let at = k; at > 0 && steps.length < 9; at = from[at]) { const said = at === k ? '' : calls(at); steps.unshift(`${/^(element|hidden)$/.test(kindOf(by[at])) ? '#' : word(by[at])}${said && `(${said})`}`); }
    return steps.join('.').replace(/\d+/g, '#').replace(/(\.#)+/g, '.#');
  };
  const large = new Map(), small = new Map(), sums = [0, 0];
  for (let k = 0; k < count; k++) {
    const size = nodes[k * N + SIZE], big = size >= LARGE, into = big ? large : small, what = (big ? way(k) : `${typeOf(k)} ${typeOf(k) === 'string' ? '' : nameOf(k)}`).slice(0, 170).replace(/\s+/g, ' '), was = into.get(what);
    sums[big ? 0 : 1] += size;
    if (was) { was[0] += size; was[1] += 1; } else into.set(what, [size, 1]);
  }
  const rows = (of, n) => [...of].sort((a, b) => b[1][0] - a[1][0]).slice(0, n).map(([what, [size, many]]) => `    ${MB(size).padStart(5)} MB ${String(many).padStart(6)} of ${what}`);
  return [`  in large pieces ${MB(sums[0])} MB:`, ...rows(large, top), `  in small ones ${MB(sums[1])} MB:`, ...rows(small, top / 3)].join('\n');
}

/** `cdp`: a session on the page. */
export async function heapMakeup(cdp) {
  const it = new Snapshot(), take = ({ chunk }) => it.take(chunk);
  cdp.on('HeapProfiler.addHeapSnapshotChunk', take);
  try { await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false }); } finally { cdp.off('HeapProfiler.addHeapSnapshotChunk', take); }
  return makeup(it.end());
}
