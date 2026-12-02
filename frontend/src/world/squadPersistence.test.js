import { describe, it, expect, afterEach, vi } from 'vitest';
import { ecs, alliesQuery } from '../ecs/world';
import { registerCreatureTypes } from '../game/creatures.js';
import { MOB_TYPES } from '../game/mobTypes.js';
import { installSquadPersistence } from './squadPersistence.js';

// A store with the fields installSquadPersistence reads, and zustand's subscribe(state, prev).
function fakeStore(init) {
  let state = { squad: [], playerPosition: { x: 0, y: 20, z: 0 }, worldLoadedAt: 0, creaturesReady: false, ...init };
  const subs = new Set();
  return {
    getState: () => state,
    setState: (p) => { const prev = state; state = { ...state, ...p }; for (const f of [...subs]) f(state, prev); },
    subscribe: (f) => { subs.add(f); return () => subs.delete(f); },
  };
}

let off = null;
afterEach(() => {
  off?.();
  off = null;
  for (const a of [...alliesQuery.entities]) ecs.remove(a);
});

describe('a loaded squad whose creatures come with the creature chunk', () => {
  it('keeps them on the roster while the chunk is out, and stands them at the player when it is in', () => {
    const saved = [{ type: 'skeleton' }, { type: 'scorchnewt', wins: 4 }];
    const store = fakeStore({ squad: saved });
    off = installSquadPersistence(store);
    expect(alliesQuery.entities.map((a) => a.type), 'a creature was built before its type was known').toEqual(['skeleton']);
    expect(store.getState().squad, 'the waiting creature left the roster').toEqual(saved);

    // A bind while the creature waits is written beside it, not over it.
    const zombie = ecs.add({ isAlly: true, type: 'zombie', baseType: 'zombie', health: 20, position: { x: 1, y: 20, z: 1 } });
    expect(store.getState().squad.map((e) => e.type), 'a bind dropped the waiting creature').toEqual(['skeleton', 'zombie', 'scorchnewt']);
    ecs.remove(zombie);

    registerCreatureTypes();
    store.setState({ creaturesReady: true });
    const newt = alliesQuery.entities.find((a) => a.type === 'scorchnewt');
    expect(newt, 'the creature did not join when the chunk came in').toBeTruthy();
    expect(newt.creatureWins, 'the creature came back without its victories').toBe(4);
    expect(newt.position.y, 'the creature was not stood over the player\'s feet').toBeGreaterThan(0);
    expect(store.getState().squad).toEqual([{ type: 'skeleton' }, { type: 'scorchnewt', wins: 4 }]);
  });

  it('asks for the chunk when any wait, and gives them back their slots from binds made meanwhile, newest first', () => {
    delete MOB_TYPES.frostkit;
    const saved = [{ type: 'skeleton' }, { type: 'frostkit' }];
    const store = fakeStore({ squad: saved, getVerbMods: () => ({ squadCap: 2 }) });
    const onWaiting = vi.fn();
    off = installSquadPersistence(store, { onWaiting });
    expect(onWaiting, 'a squad with a waiting creature did not ask for the chunk').toHaveBeenCalledTimes(1);

    // The cap counts bodies, so a bind fills the waiting creature's slot.
    const zombie = ecs.add({ isAlly: true, type: 'zombie', baseType: 'zombie', health: 20, maxHealth: 100, position: { x: 1, y: 20, z: 1 } });
    expect(alliesQuery.entities, 'SETUP: the bind did not fill the cap').toHaveLength(2);

    registerCreatureTypes();
    store.setState({ creaturesReady: true });
    expect(alliesQuery.entities.map((a) => a.type), 'the saved creature did not get its slot back').toEqual(['skeleton', 'frostkit']);
    expect(alliesQuery.entities, 'the bind made while it waited was kept over the cap').not.toContain(zombie);
    expect(store.getState().squad).toEqual(saved);
  });
});
