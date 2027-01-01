// heap.mjs: what the page's own memory is made of, from Chrome's snapshot of it: the largest pieces, each under the way from the window to it, and the
// small ones by their kind. `cdp` is a session on the page.
const MB = (n) => (n / 1048576).toFixed(1);

/** Reads the snapshot as it comes: two long lists of numbers and one of words, where the whole would be too long for one string. */
class Reader {
  head = ''; nodes = null; edges = null; n = 0; part = 'head'; word = 0; open = false; minus = false; words = [];
  take(chunk) {
    let i = 0;
    while (i < chunk.length) {
      if (this.part === 'head') {
        this.head += chunk.slice(i); i = chunk.length;
        const at = this.head.indexOf('"nodes":[');
        if (at < 0) continue;
        const rest = this.head.slice(at + 9);
        this.meta = JSON.parse(`${this.head.slice(0, at).trim().replace(/,\s*$/, '')}}`).snapshot;
        this.nodes = new Float64Array(this.meta.node_count * this.meta.meta.node_fields.length);
        this.edges = new Float64Array(this.meta.edge_count * this.meta.meta.edge_fields.length);
        this.into = this.nodes; this.part = 'numbers';
        chunk = rest; i = 0;
      } else if (this.part === 'numbers') {
        for (; i < chunk.length; i++) {
          const c = chunk.charCodeAt(i);
          if (c >= 48 && c <= 57) { this.word = this.word * 10 + c - 48; this.open = true; continue; }
          if (this.open) { this.into[this.n++] = this.word; this.word = 0; this.open = false; }
          if (c === 93) { this.part = 'between'; this.tail = ''; i++; break; }
        }
      } else if (this.part === 'between') {
        this.tail += chunk.slice(i); i = chunk.length;
        const e = this.into === this.nodes ? this.tail.indexOf('"edges":[') : -1, s = this.tail.indexOf('"strings":[');
        if (e >= 0) { chunk = this.tail.slice(e + 9); i = 0; this.into = this.edges; this.n = 0; this.part = 'numbers'; } else if (s >= 0) { this.words.push(this.tail.slice(s + 10)); this.part = 'strings'; }
      } else { this.words.push(chunk.slice(i)); i = chunk.length; }
    }
  }
  end() { const text = this.words.join(''); this.strings = JSON.parse(text.slice(0, text.lastIndexOf(']') + 1)); this.words = []; }
}

export function tell(r, { top = 70, least = 24 * 1024 } = {}) {
  const { node_fields: nf, edge_fields: ef, node_types: [types], edge_types: [etypes] } = r.meta.meta, { nodes, edges, strings } = r;
  const N = nf.length, E = ef.length, [T, NAME, SIZE, COUNT] = ['type', 'name', 'self_size', 'edge_count'].map((f) => nf.indexOf(f)), [ET, EN, TO] = ['type', 'name_or_index', 'to_node'].map((f) => ef.indexOf(f));
  const count = nodes.length / N, first = new Uint32Array(count + 1);
  for (let k = 0; k < count; k++) first[k + 1] = first[k] + nodes[k * N + COUNT];
  // The shortest way to each thing from the window; what only a weak hand holds is left for last.
  const from = new Int32Array(count).fill(-1), by = new Int32Array(count).fill(-1), line = new Uint32Array(count);
  let head = 0, tail = 0;
  const weak = etypes.indexOf('weak'), named = new Set(['property', 'context', 'element', 'internal', 'hidden', 'shortcut'].map((t) => etypes.indexOf(t)));
  from[0] = 0; line[tail++] = 0;
  // A table that only remembers a thing for as long as somebody else holds it, and the tools' own hand on it, say nothing: they come after every other way.
  const shy = new Map(), isShy = (e) => { const t = etypes[edges[e * E + ET]]; if (t !== 'internal' && t !== 'hidden') return false; const v = edges[e * E + EN]; if (!shy.has(v)) shy.set(v, /part of key|DevTools/.test(strings[v] ?? '')); return shy.get(v); };
  for (const late of [false, true]) for (head = 0; head < tail;) {
    const k = line[head++];
    for (let e = first[k]; e < first[k + 1]; e++) {
      if (edges[e * E + ET] === weak || (!late && isShy(e))) continue;
      const to = edges[e * E + TO] / N;
      if (from[to] < 0) { from[to] = k; by[to] = e; line[tail++] = to; }
    }
  }
  const nameOf = (k) => strings[nodes[k * N + NAME]];
  const edgeName = (e) => { const t = etypes[edges[e * E + ET]], v = edges[e * E + EN]; return t === 'element' || t === 'hidden' ? '#' : strings[v]; };
  const own = new Map();
  /** What a thing calls itself: a mesh's, a geometry's or a picture's own name. */
  const calls = (k) => {
    if (own.has(k)) return own.get(k);
    let is = '';
    for (let e = first[k]; e < first[k + 1]; e++) if (etypes[edges[e * E + ET]] === 'property' && /^(name|url|src|key|label)$/.test(strings[edges[e * E + EN]])) { const to = edges[e * E + TO] / N; if (/string/.test(types[nodes[to * N + T]]) && nameOf(to)) { is = nameOf(to).slice(0, 48); break; } }
    own.set(k, is);
    return is;
  };
  const way = (k, most = 9) => {
    const steps = [];
    for (let at = k; at > 0 && steps.length < most; at = from[at]) { const said = at === k ? '' : calls(at); steps.push(`${edgeName(by[at])}${said ? `(${said})` : ''}`); }
    return steps.reverse().join('.').replace(/\d+/g, '#').replace(/(\.#)+/g, '.#');
  };
  const kinds = {}, large = new Map(), small = new Map();
  let all = 0, lost = 0;
  for (let k = 0; k < count; k++) {
    const size = nodes[k * N + SIZE], type = types[nodes[k * N + T]];
    all += size; kinds[type] = (kinds[type] ?? 0) + size;
    if (from[k] < 0) lost += size;
    const into = size >= least ? large : small, what = size >= least ? `${from[k] < 0 ? '(held by nobody, or weakly) ' : way(k)} [${nameOf(k).slice(0, 40)}]` : `${type} ${type === 'string' || type === 'concatenated string' ? '' : nameOf(k).slice(0, 60)}`;
    const was = into.get(what); if (was) { was[0] += size; was[1] += 1; } else into.set(what, [size, 1]);
  }
  const rows = (m, n) => [...m].sort((a, b) => b[1][0] - a[1][0]).slice(0, n).map(([what, [size, many]]) => `    ${MB(size).padStart(6)} MB  ${String(many).padStart(6)} of ${what}`);
  return [`  ${MB(all)} MB in ${count} things, ${MB(lost)} of it held by nobody: ${Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([t, s]) => `${t} ${MB(s)}`).join(', ')}`,
    `  the large pieces, ${MB([...large.values()].reduce((s, [v]) => s + v, 0))} MB:`, ...rows(large, top), '  the small ones:', ...rows(small, 40)].join('\n');
}

export async function heapTold(cdp, what) {
  const r = new Reader(), take = ({ chunk }) => r.take(chunk);
  cdp.on('HeapProfiler.addHeapSnapshotChunk', take);
  await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
  cdp.off('HeapProfiler.addHeapSnapshotChunk', take);
  r.end();
  console.log(`HEAP ${what}\n${tell(r)}\nHEAP end`);
}
export { Reader };
