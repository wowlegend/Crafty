import { describe, it, expect } from 'vitest';
import { worldName } from './worldName.ts';

/** The title and the World Manager once greeted a player by the save's file name: "Save_12/23/2026, 1:04:11 PM". */
describe('what a world is called', () => {
  const minted = (id: string) => ({ id, name: `Save_${new Date(0).toLocaleString()}` });

  it('a world its player named keeps the name, in either language', () => {
    for (const locale of ['en', 'zh-CN']) expect(worldName({ id: 'local_1', name: 'Skyhold Keep' }, locale)).toBe('Skyhold Keep');
  });

  it('one nobody named goes by a place name of its own, the same at every look, and few worlds share one', () => {
    const ids = Array.from({ length: 60 }, (_, i) => `local_${1766480000000 + i * 86_400_123}`);
    expect(worldName(minted(ids[0]), 'en')).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    expect(worldName(minted(ids[0]), 'zh-CN')).toMatch(/^\p{Script=Han}{4}$/u);
    expect(worldName({ id: ids[0] }, 'en')).toBe(worldName(minted(ids[0]), 'en'));
    expect(new Set(ids.map((id) => worldName(minted(id), 'en'))).size).toBeGreaterThan(40);
  });
});
