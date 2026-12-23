// The registry (memory/registry.jsonl, one JSON row a line) merged row by row, so no landing stops on it.
export const REGISTRY = 'memory/registry.jsonl';
const RANK = { open: 0, 'in-flight': 1, closed: 2 };

const rowsOf = (text) => {
  const rows = new Map();
  for (const line of String(text).split('\n')) {
    if (!line.trim()) continue;
    let id = line;
    try { id = JSON.parse(line).id ?? line; } catch { /* an unreadable line is its own row */ }
    rows.set(id, line);
  }
  return rows;
};
const rank = (line) => { try { return RANK[JSON.parse(line).state] ?? -1; } catch { return -1; } };

/**
 * PURE. Three-way merge by row id. A row one side changed (or added, or deleted) takes that side; one both changed keeps
 * the copy further along (closed, then in flight, then open), and theirs where they stand level.
 */
export function mergeRegistry(base, ours, theirs) {
  const [b, o, t] = [base, ours, theirs].map(rowsOf);
  const out = [];
  for (const id of new Set([...o.keys(), ...t.keys()])) {
    const [was, mine, yours] = [b.get(id), o.get(id), t.get(id)];
    let line;
    if (mine === yours || yours === was) line = mine;
    else if (mine === was) line = yours;
    else if (mine === undefined || yours === undefined) line = mine ?? yours;
    else line = rank(mine) > rank(yours) ? mine : yours;
    if (line !== undefined) out.push(line);
  }
  return `${out.join('\n')}\n`;
}
