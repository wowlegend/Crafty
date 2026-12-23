import React from 'react';
import App from './App';
import { ErrorBoundary } from './ui/ErrorBoundary.jsx';
import { useGameStore } from './store/useGameStore';
import { bootWorld, bootNoteWaits } from './game/worldBoot.js';
import { sessionStore } from './game/worldSwitch.js';
import { listWorlds, readWorld, pruneEmptySlots, emptyPlaceholder } from './game/worldSaves.js';
import { JOIN_CODE } from './net/coopFlag.js';

/**
 * The page's start: load the world this tab plays into the store, then render (game/worldBoot.js says why the load comes
 * first). `root` is a React root, or anything with its `render`. A page opened from a friend's invite plays that friend's
 * world instead (net/boot.jsx), unless this tab is on its way to a world of the player's own.
 * @param {{ render: (el: React.ReactElement) => void }} root
 */
export function startGame(root) {
  const play = () => root.render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
  const own = () => {
    if (JOIN_CODE !== null) history.replaceState(null, '', `${location.pathname}?coop`); // a refresh stays with it
    loadOwn();
    play();
  };
  if (JOIN_CODE !== null && !bootNoteWaits(sessionStore())) {
    import('./net/boot.jsx').then(({ joinFromInvite }) => joinFromInvite(root, JOIN_CODE, { play, home: own }), own);
  } else own();
}

function loadOwn() {
  bootWorld({ store: useGameStore, session: sessionStore(), saves: { listWorlds, readWorld, pruneEmptySlots, emptyPlaceholder } });
}
