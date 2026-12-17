import { describe, expect, it } from 'vitest';
import { bytesBySource, decodeMappings } from '../../scripts/dev/boot-bytes.mjs';

// A chunk of two lines: "aaaabb" then "cc". Line 1: col 0 from a.js, col 4 from b.js; line 2: col 0 from a.js again.
// VLQ: AAAA = [0,0,0,0]; ICAA = [4,1,0,0] (col +4, source +1); line 2 ADAA = [0,-1,0,0] (back to source 0).
const MAP = { version: 3, sources: ['a.js', 'b.js'], mappings: 'AAAA,ICAA;ADAA' };

describe('boot-bytes: bytes per source through a source map', () => {
  it('decodes columns and sources, the source carried across lines', () => {
    expect(decodeMappings(MAP.mappings)).toEqual([[{ col: 0, src: 0 }, { col: 4, src: 1 }], [{ col: 0, src: 0 }]]);
  });

  it('credits each segment the bytes up to the next one, or to the end of its line', () => {
    expect(Object.fromEntries(bytesBySource('aaaabb\ncc', MAP))).toEqual({ 'a.js': 6, 'b.js': 2 });
  });

  it('decodes a negative and a multi-digit field (gC is 32, D is -1)', () => {
    expect(decodeMappings('gCAAA,DAAA')[0].map((s) => s.col)).toEqual([32, 31]);
  });
});
