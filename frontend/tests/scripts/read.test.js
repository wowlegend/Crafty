import { describe, expect, it } from 'vitest';
import { changed, readers } from '../../scripts/dev/read.mjs';
import { brought, said } from '../../scripts/ci/known-faults.mjs';

describe('what nobody has read yet', () => {
  it('a move counts for nothing, a picture and a test neither, and a moved file is known by both its places', () => {
    expect(changed([
      '0\t0\tfrontend/src/{ => player}/keys.ts',
      '12\t3\tfrontend/src/{ => player}/Player.tsx',
      '9\t9\tfrontend/src/a.ts => frontend/src/b.ts',
      '-\t-\tfrontend/src/render/models/husk.glb',
      '40\t0\tfrontend/src/fight/scrape.test.ts',
    ].join('\n'))).toEqual([
      { added: 12, path: 'frontend/src/player/Player.tsx', was: 'frontend/src/Player.tsx' },
      { added: 9, path: 'frontend/src/b.ts', was: 'frontend/src/a.ts' },
    ]);
  });

  it('every file has one reader, none has more than one can take in, and a few lines go with their neighbour', () => {
    const files = [
      ...Array.from({ length: 20 }, (_, i) => ({ added: 500, path: `frontend/src/render/f${i}.ts`, was: '' })),
      { added: 30, path: 'frontend/src/net/session.ts', was: '' }, { added: 40, path: 'frontend/api/room.js', was: '' },
      { added: 900, path: 'frontend/src/player/Player.tsx', was: '' }, { added: 5, path: '.github/workflows/ci.yml', was: '' },
    ];
    const all = readers(files);
    expect(all.flatMap((r) => r.files.map((f) => f.path)).sort()).toEqual(files.map((f) => f.path).sort());
    expect(Math.max(...all.map((r) => r.lines))).toBeLessThanOrEqual(4500);
    expect(all.map((r) => r.name)).toEqual(['friends+player-and-input', 'picture-1', 'picture-2', 'picture-3', 'landing']);
  });
});

it('a serious known fault is named, a small one counted, and no answer is not called good', () => {
  const v = { a: { name: 'left', severity: 'high', fixAvailable: true }, b: { name: 'right', severity: 'low' } };
  expect(said({ metadata: { vulnerabilities: { total: 2 } }, vulnerabilities: v })).toMatchObject({ serious: ['left (high)'] });
  expect(said({ metadata: { vulnerabilities: { total: 1 } }, vulnerabilities: { b: v.b } })).toEqual({ serious: [], text: 'no serious fault known, 1 small' });
  expect(said({ message: 'ENOTFOUND' }).text).toMatch(/not asked/);
});

it('a change is stopped for a fault it brings in, not for one main has too, and not on half an answer', () => {
  const has = (...names) => said({ metadata: { vulnerabilities: { total: names.length } }, vulnerabilities: Object.fromEntries(names.map((name) => [name, { name, severity: 'high', fixAvailable: name === 'ws' }])) });
  expect(brought(has('vite', 'ws'), has('vite'))).toEqual(['ws (high)']);
  expect(brought(has('vite'), has('vite', 'ws'))).toEqual([]);
  expect(brought(has('vite'), said({ message: 'ENOTFOUND' }))).toEqual([]);
});
