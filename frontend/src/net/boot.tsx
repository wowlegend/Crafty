// boot.jsx — a page opened from an invite (`/?join=CODE`): the join screen first, then the host's world with this
// player's own character in it, and the character's own save under it (net/guestSave.js).
import React, { type ReactElement } from 'react';
import { useGameStore } from '../store/useGameStore.jsx';
import { buildSaveData, type Stored } from '../game/saveSchema.ts';
import { listWorlds, readWorld, emptyPlaceholder } from '../game/worldSaves.js';
import { forgetLoad, takeBootNote, visitorsWorld } from '../game/worldBoot.js';
import { sessionStore } from '../game/worldSwitch.js';
import { readPrologueEligible } from '../game/prologueFlags.ts';
import { joinedSave } from './guestSave.ts';
import { saveHome, type Home } from './saveHome.ts';
import { net, setNetRole } from './role.ts';
import { company } from './company.ts';
import { nameText } from './names.ts';
import { t } from '../i18n/i18n.ts';
import { joinOpenWorld, joinWorld, failJoin, useCoop } from './session.ts';
import { dropWait, readWait } from './leftOpen.ts';
import { JoinScreen } from './ui/JoinScreen.tsx';

function homeWorld(): Home {
  const found = visitorsWorld({ listWorlds, readWorld, emptyPlaceholder }, sessionStore()) as { entry: { id: string; name?: string | null }; data: Stored & { name?: string | null } } | null;
  if (found) return { id: found.entry.id, name: found.entry.name || found.data.name || null, data: found.data };
  const data = buildSaveData(useGameStore.getInitialState(), { position: { x: 0, y: 18, z: 0 } });
  data.game_state.hearthLit = !readPrologueEligible(); // their own first night is still ahead of them
  return { id: null, name: null, data };
}

/** `code` is a friend's; null, a world open to all. `go` renders the game, or starts this player's own world instead. */
export function joinFromInvite(root: { render(el: ReactElement): void }, code: string | null, go: { play(): void; home(): void }) {
  // This page was in that world a moment ago, whose host's page went or whose line broke: it knocks by itself, goes straight in,
  // and stands where it stood.
  const back = code === null ? null : readWait(code);
  let waits = !!back && !back.asked; // for a host who is loading the game again, once
  const enter = async () => {
    const found = await (code === null ? joinOpenWorld() : joinWorld(code, waits, back?.by));
    waits = false;
    if (!found) return;
    const home = homeWorld();
    // The host's own save in this same browser (two tabs of one computer): play, and write nothing over it.
    const guestOfSelf = home.id !== null && home.id === found.slot;
    const store = useGameStore;
    try {
      store.getState().loadWorldData(joinedSave(home.data, found.world, back?.at ?? found.at, found.slot));
    } catch (err) {
      console.error('coop: the world did not load', err);
      forgetLoad(store);
      found.leave();
      failJoin('version');
      return;
    }
    const name = found.host ? nameText(found.host.name, store.getState().locale) : t('coop.world.title');
    store.setState({ continueWorld: { id: null, name, level: store.getState().level, savedAt: null } });
    company.visit = { to: found.host ? name : null, as: nameText(useCoop.getState().card.name, store.getState().locale) };
    setNetRole('guest');
    company.cameBack = back?.at ? (back.at.aboard ? 'aboard' : 'ashore') : null;
    company.toShip = !back?.at && found.aboard;
    company.firstGame = home.data.game_state?.hearthLit === false && store.getState().level === 1;
    net.save = guestOfSelf ? () => true : saveHome(home, found.slot);
    net.home = () => home.id;
    // From here a plain load goes home, to the world this visit saves last.
    const session = sessionStore();
    if (session) takeBootNote(session);
    dropWait();
    found.enter();
    go.play();
    if (back) store.getState().markGameStarted();
  };
  root.render(<JoinScreen open={code === null} fresh={homeWorld().id === null} onJoin={enter} onHome={() => { dropWait(); useCoop.setState({ problem: null, open: false }); go.home(); }} />);
  if (back) enter();
}
