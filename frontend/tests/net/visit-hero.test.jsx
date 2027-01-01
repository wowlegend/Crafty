// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { buildSaveData } from '../../src/game/saveSchema.js';
import { bootWorld, leaveTabNote } from '../../src/game/worldBoot.js';
import * as saves from '../../src/game/worldSaves.js';
import { net, setNetRole } from '../../src/net/role.js';
import { readWorldPart, worldPart } from '../../src/net/guestSave.js';
import { joinFromInvite } from '../../src/net/boot.jsx';
import { goToWorld } from '../../src/game/worldSwitch.js';

vi.mock('../../src/game/pageReload.js', () => ({ reloadPage: () => {} }));

const door = vi.hoisted(() => ({ found: null }));
vi.mock('../../src/net/session.js', () => ({ joinWorld: async () => door.found, failJoin: () => {}, giveUp: () => {}, useCoop: Object.assign(() => ({}), { getState: () => ({ card: { name: [0, 0] } }) }) }));

/** A visit is played with the hero this tab's title showed, and "Go back to my world" goes back to them. */
const S = () => useGameStore.getState();
const AT = { x: 1, y: 40, z: 1 };
const save = (id, name, level) => saves.writeWorld(id, { name, created_at: '2026-12-01T00:00:00Z', is_owner: true, saved_at: '2026-12-01T00:00:00Z' }, buildSaveData({ ...useGameStore.getInitialState(), level }, { position: AT }));
const titleOf = () => { useGameStore.setState(useGameStore.getInitialState(), true); bootWorld({ store: useGameStore, session: sessionStorage, saves }); return S(); };
/** Leave the title by an invite's link, join, and play the friend's world a while. */
async function visit(happens = true) {
  leaveTabNote(S(), sessionStorage);
  useGameStore.setState(useGameStore.getInitialState(), true);
  door.found = happens && { world: readWorldPart(JSON.parse(JSON.stringify(worldPart(buildSaveData(useGameStore.getInitialState(), { position: AT }))))), at: AT, slot: 'local_host', host: { name: [1, 1] }, enter() {}, leave() {} };
  let screen = null;
  joinFromInvite({ render: (el) => { screen = el; } }, 'CODE', { play() {}, home() {} });
  await screen.props.onJoin();
  if (!happens) return;
  useGameStore.setState({ gameStarted: true });
  S().addCoins(5);
  expect(S().saveActiveWorld(AT)).toBe(true);
}

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
afterEach(() => { setNetRole('solo'); net.save = null; });

describe('whose hero visits', () => {
  it('a world just begun and left empty is passed over, and the way home is to the hero who went', async () => {
    save('local_old', 'Skyhold Keep', 8);
    save('local_new', 'Save_12/23/2026', 1);
    sessionStorage.setItem('crafty.boot', JSON.stringify({ world: 'local_new' }));
    expect(titleOf()._sessionWorldId, 'SETUP').toBe('local_new');
    await visit();
    expect(S().level).toBe(8);
    expect(titleOf(), 'home was the empty new world').toMatchObject({ _sessionWorldId: 'local_old', level: 8, coins: 5 });
  });

  it('an older world opened from the World Manager sends its own hero, not the one saved last', async () => {
    save('local_a', 'First Vale', 3);
    save('local_b', 'Second Vale', 12);
    sessionStorage.setItem('crafty.boot', JSON.stringify({ world: 'local_a' }));
    expect(titleOf()._sessionWorldId, 'SETUP').toBe('local_a');
    await visit();
    expect(S().level).toBe(3);
    expect(titleOf()).toMatchObject({ _sessionWorldId: 'local_a', level: 3, coins: 5 });
  });

  it('their own worlds can be renamed, deleted and gone to from a friend\'s', async () => {
    save('local_a', 'First Vale', 3);
    save('local_b', 'Second Vale', 12);
    titleOf();
    await visit();
    const home = saves.listWorlds()[0].id, other = home === 'local_a' ? 'local_b' : 'local_a';
    saves.renameWorld(home, 'Skyhold Keep');
    expect(S().saveActiveWorld(AT)).toBe(true);
    expect(saves.listWorlds()[0]).toMatchObject({ id: home, name: 'Skyhold Keep' });
    saves.deleteWorldByHand(home);
    expect(goToWorld({ world: other }), 'kept in the friend\'s world by a save with nowhere to go').toBeNull();
    expect(saves.listWorlds().map((w) => w.id), 'the deleted world came back').toEqual([other]);
  });

  it('one whose own world only dropped out of the list, by no wish of theirs, has it saved again; one who deleted it in another tab is told', async () => {
    save('local_a', 'First Vale', 3);
    titleOf();
    await visit();
    saves.deleteWorld('local_a'); // as clearing the site's data does, or a tab short of room
    S().addCoins(5);
    expect([S().saveActiveWorld(AT), S().slotConflict]).toEqual([true, null]);
    expect(saves.readWorld('local_a').progression).toMatchObject({ level: 3, coins: 10 });
    saves.deleteWorldByHand('local_a');
    expect([S().saveActiveWorld(AT), S().slotConflict]).toEqual([false, { id: 'local_a', deleted: true }]);
  });

  it('a visit that does not come about leaves the tab on the world it had', async () => {
    save('local_a', 'First Vale', 3);
    save('local_b', 'Second Vale', 12);
    sessionStorage.setItem('crafty.boot', JSON.stringify({ world: 'local_a' }));
    titleOf();
    await visit(false);
    expect(titleOf()._sessionWorldId).toBe('local_a');
  });
});
