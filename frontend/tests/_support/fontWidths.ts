// fontWidths.ts: how wide the game's own letters are, read out of the font files a page loads, for a test of what must fit where a
// canvas is written on: `measureText` without a browser. Kerning is left out, which only makes a line a little wider than it is.
import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';

const TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca'];

/** The widths of one font of public/fonts, by character, in parts of its em; null for one it does not have. */
export function widthsOf(name: string): (ch: string) => number | null {
  const b = readFileSync(new URL(`../../public/fonts/${name}.woff2`, import.meta.url));
  let p = 48;
  const varint = () => { for (let n = 0; ;) { const c = b[p++]; n = n * 128 + (c & 127); if (!(c & 128)) return n; } };
  const at: Record<string, number> = {};
  let offset = 0;
  for (let i = b.readUInt16BE(12); i > 0; i--) {
    const flags = b[p++], known = flags & 63;
    const tag = known === 63 ? b.toString('latin1', p, (p += 4)) : TAGS[known] ?? String(known);
    const plain = varint(), changed = tag === 'glyf' || tag === 'loca' ? flags >> 6 !== 3 : flags >> 6 !== 0;
    if (changed && tag === 'hmtx') throw new Error(`${name}: its widths are packed in a way this does not read`);
    at[tag] = offset;
    offset += changed ? varint() : plain;
  }
  const d = brotliDecompressSync(b.subarray(p, p + b.readUInt32BE(20)));
  const em = d.readUInt16BE(at.head + 18), own = d.readUInt16BE(at.hhea + 34);
  const width = (glyph: number) => d.readUInt16BE(at.hmtx + 4 * Math.min(glyph, own - 1)) / em;
  const maps = Array.from({ length: d.readUInt16BE(at.cmap + 2) }, (_, i) => at.cmap + d.readUInt32BE(at.cmap + 4 + 8 * i + 4));
  const four = maps.find((m) => d.readUInt16BE(m) === 4);
  if (four === undefined) throw new Error(`${name}: no table of characters this reads`);
  const n = d.readUInt16BE(four + 6), ends = four + 14, starts = ends + n + 2;
  return (ch) => {
    const c = ch.codePointAt(0)!;
    for (let i = 0; i < n; i += 2) {
      if (d.readUInt16BE(ends + i) < c) continue;
      const from = d.readUInt16BE(starts + i);
      if (from > c) return null;
      const delta = d.readUInt16BE(starts + n + i), to = starts + 2 * n + i, off = d.readUInt16BE(to);
      const glyph = off ? d.readUInt16BE(to + off + 2 * (c - from)) : c;
      return glyph || !off ? width((glyph + delta) & 0xffff) : null;
    }
    return null;
  };
}

/** `text` at `px` in the first of these fonts that has each letter. One that none has is taken as wide as it is tall. */
export function measureIn(fonts: readonly string[], px: number) {
  const all = fonts.map(widthsOf);
  return (text: string) => [...text].reduce((sum, ch) => sum + (all.map((f) => f(ch)).find((w) => w !== null) ?? 1) * px, 0);
}
