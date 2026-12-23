// boot.jsx — a page opened from an invite (`/?join=CODE`): the join screen first, then the host's world with this
// player's own character in it, and the character's own save under it (net/guestSave.js).
import React from 'react';
import { useGameStore } from '../store/useGameStore';
import { buildSaveData, asRespawned } from '../game/saveSchema.js';
import { listWorlds, readWorld, writeWorld, mintWorldId, emptyPlaceholder } from '../game/worldSaves.js';
import { forgetLoad, takeBootNote, visitorsWorld } from '../game/worldBoot.js';
import { sessionStore } from '../game/worldSwitch.js';
import { readPrologueEligible } from '../game/prologueFlags.js';
import { joinedSave, homeSave } from './guestSave.js';
import { net, setNetRole } from './role.js';
import { nameText } from './names.js';
import { joinWorld, failJoin } from './session.js';
import { JoinScreen } from './ui/JoinScreen.jsx';

/** This player's own world, or a new one's: { id, name, data }, id null until its first save. */
function homeWorld() {
  const found = visitorsWorld({ listWorlds, readWorld, emptyPlaceholder }, sessionStore());
  if (found) return { id: found.entry.id, name: found.entry.name || found.data.name || null, data: found.data };
  const data = buildSaveData(useGameStore.getInitialState(), { position: { x: 0, y: 18, z: 0 } });
  data.game_state.hearthLit = !readPrologueEligible(); // their own first night is still ahead of them
  return { id: null, name: null, data };
}

/** Every save made on this page writes the character home, and never the world it visits, which its host keeps in `slot`. */
export function saveHome(home, slot) {
  let savedAt = home.id ? listWorlds().find((w) => w.id === home.id)?.saved_at ?? null : null;
  let failing = false;
  return (position) => {
    const st = useGameStore.getState();
    if (st.isCaptureMode || !st.gameStarted || !home) return false;
    const built = buildSaveData(st, { position });
    const live = st.isAlive === false ? asRespawned(built) : built;
    if (!home.id) home.id = mintWorldId();
    const entry = listWorlds().find((w) => w.id === home.id);
    // Their own world was deleted, in the World Manager or another tab: nothing is left to save, or to keep them here.
    if (savedAt && !entry) { useGameStore.setState({ _slotDeleted: true }); return false; }
    // The same character is being played in another tab, which saved since: this one stops, as a world's own save does.
    if (entry?.saved_at && savedAt && entry.saved_at > savedAt) {
      if (!st.slotConflict) useGameStore.setState({ slotConflict: { id: home.id } });
      return false;
    }
    const now = new Date().toISOString();
    const meta = { name: entry?.name || home.name || live.save_name, created_at: entry?.created_at || now, is_owner: true, saved_at: now };
    if (entry && 'is_public' in entry) meta.is_public = entry.is_public;
    const ok = writeWorld(home.id, meta, homeSave(home.data, live, slot));
    if (ok) savedAt = now;
    else if (!failing) st.addNotification?.('save.failed', 'warning');
    failing = !ok;
    return ok;
  };
}

/**
 * @param {{ render: (el: React.ReactElement) => void }} root
 * @param {string} code
 * @param {{ play: () => void, home: () => void }} go render the game, or start this player's own world instead
 */
export function joinFromInvite(root, code, go) {
  const enter = async () => {
    const found = await joinWorld(code);
    if (!found) return;
    const home = homeWorld();
    // The host's own save in this same browser (two tabs of one computer): play, and write nothing over it.
    const guestOfSelf = home.id !== null && home.id === found.slot;
    const store = useGameStore;
    try {
      store.getState().loadWorldData(joinedSave(home.data, found.world, found.at, found.slot));
    } catch (err) {
      console.error('coop: the world did not load', err);
      forgetLoad(store);
      found.leave();
      failJoin('version');
      return;
    }
    const name = nameText(found.host.name, store.getState().locale);
    store.setState({ continueWorld: { id: null, name, level: store.getState().level, savedAt: null } });
    setNetRole('guest');
    net.save = guestOfSelf ? () => true : saveHome(home, found.slot);
    // From here a plain load goes home, to the world this visit saves last.
    if (sessionStore()) takeBootNote(sessionStore());
    found.enter();
    go.play();
  };
  root.render(<JoinScreen onJoin={enter} onHome={go.home} />);
}
