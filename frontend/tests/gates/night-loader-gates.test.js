import { describe, it, expect } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { loadNight, loadNightWhenBuilt } from '../../src/night/nightLoader.js';

/** The boot carries only night/nightLoader.ts, which fetches the night's chunk once the world is built. */
const counting = () => { const load = () => { load.calls += 1; return Promise.resolve(); }; load.calls = 0; return load; };

describe('loadNightWhenBuilt', () => {
  it('fetches nothing while the world is unbuilt, then once when it is built, and not again', () => {
    const store = createStore(() => ({ isSpawnChunkLoaded: false, other: 0 }));
    const load = counting();
    loadNightWhenBuilt(store, load);
    store.setState({ other: 1 });
    expect(load.calls, 'the night was fetched before the world was built').toBe(0);
    store.setState({ isSpawnChunkLoaded: true, worldDrawn: true });
    expect(load.calls, 'the world built and the night was not fetched').toBe(1);
    store.setState({ other: 2 });
    store.setState({ isSpawnChunkLoaded: true, worldDrawn: true, other: 3 });
    expect(load.calls, 'the night was fetched again after the world was built').toBe(1);
  });

  it('fetches at once when the world is already built', () => {
    const store = createStore(() => ({ isSpawnChunkLoaded: true, worldDrawn: true }));
    const load = counting();
    loadNightWhenBuilt(store, load);
    expect(load.calls, 'a world already built did not fetch the night').toBe(1);
  });

  // A failure left unhandled fails this run.
  it('swallows a failed fetch: no unhandled rejection', async () => {
    const store = createStore(() => ({ isSpawnChunkLoaded: false }));
    let calls = 0;
    const failing = () => { calls += 1; return Promise.reject(new Error('offline')); };
    loadNightWhenBuilt(store, failing);
    store.setState({ isSpawnChunkLoaded: true, worldDrawn: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(calls, 'SETUP: the failing fetch was not tried').toBe(1);
  });
});

describe('loadNight', () => {
  it('imports the real chunk and installs it once: the same handle every call', async () => {
    const a = await loadNight();
    const b = await loadNight();
    expect(a?.chunk, 'the night chunk did not install, or its handle lost its name').toBe('crafty:night-chunk');
    expect(b, 'a second call installed the chunk again').toBe(a);
  });
});
