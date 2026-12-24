import { describe, expect, it } from 'vitest';
import type { WorldSave } from '../game/worldSaves.ts';
import { mergeWorlds } from './keptHero.ts';

const w = (id: string, at: string) => ({ entry: { id, saved_at: at }, save: { id, saved_at: at } as WorldSave });
const here = (...of: [id: string, at: string][]) => (id: string) => { const f = of.find(([i]) => i === id); return f ? w(...f).save : null; };
const what = ({ write, copy }: ReturnType<typeof mergeWorlds>) => ({ write: write.map((x) => x.entry.id), copy: copy.map((x) => x.entry.id) });

describe('a world here and on the server', () => {
  it('comes in when it is new, and when only the other device played on', () => {
    expect(what(mergeWorlds([w('a', '2'), w('b', '1')], here(['a', '1']), { a: '1' }, null))).toEqual({ write: ['a', 'b'], copy: [] });
  });
  it('stays as it is when only this one played on, or neither did', () => {
    expect(what(mergeWorlds([w('a', '1'), w('b', '5')], here(['a', '3'], ['b', '5']), { a: '1' }, null))).toEqual({ write: [], copy: [] });
  });
  it('is there twice when both played on, or met for the first time, or it is being played', () => {
    expect(what(mergeWorlds([w('a', '2'), w('b', '2')], here(['a', '3'], ['b', '1']), { a: '1' }, null))).toEqual({ write: [], copy: ['a', 'b'] });
    expect(what(mergeWorlds([w('a', '2')], here(['a', '1']), { a: '1' }, 'a'))).toEqual({ write: [], copy: ['a'] });
  });
  it('that was deleted here comes back only when the other device played on in it', () => {
    expect(what(mergeWorlds([w('a', '1'), w('b', '2')], here(), { a: '1', b: '1' }, null))).toEqual({ write: ['b'], copy: [] });
  });
});
