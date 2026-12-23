import { expect, it } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore.tsx';

// Two subjects with a field of one name would lose the first in silence: the later spread wins (store/useGameStore.tsx).
it('no field of the store is in two subjects', () => {
  const files = import.meta.glob<Record<string, unknown>>('../../src/store/*.ts', { eager: true });
  const seen = new Map<string, string>(), twice: string[] = [];
  for (const [path, file] of Object.entries(files)) {
    const name = path.slice(path.lastIndexOf('/') + 1, -3), make = file[name];
    if (typeof make !== 'function') continue;
    const store = { setState() {}, getState: useGameStore.getState, getInitialState: useGameStore.getInitialState };
    for (const key of Object.keys(make(store.setState, store.getState, store))) {
      if (seen.has(key)) twice.push(`${key}: ${seen.get(key)} and ${name}`);
      seen.set(key, name);
    }
  }
  expect(twice).toEqual([]);
  expect([...seen.keys()].sort()).toEqual(Object.keys(useGameStore.getInitialState()).sort());
});
