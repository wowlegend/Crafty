import React, { type ReactElement } from 'react';
import App from './App.jsx';
import { ErrorBoundary } from './ui/ErrorBoundary.tsx';
import { codeLost } from './ui/lazyScene.ts';
import { useGameStore } from './store/useGameStore.jsx';
import { bootBroke, bootWorld, bootNoteWaits } from './game/worldBoot.js';
import { sessionStore } from './game/worldSwitch.ts';
import { listWorlds, readWorld, pruneEmptySlots, emptyPlaceholder } from './game/worldSaves.js';
import { invitedTo, lawAsked, nightSent, toOpenWorld } from './net/invited.ts';

/**
 * The page's start: load the world this tab plays into the store, then render (game/worldBoot.ts says why the load comes
 * first). `root` is a React root, or anything with its `render`. A page opened from a friend's invite plays that friend's
 * world instead (net/boot.tsx), unless this tab is on its way to a world of the player's own.
 */
export function startGame(root: { render(el: ReactElement): void }) {
  const play = () => root.render(
    <ErrorBoundary onCrash={(error) => { if (!codeLost(error)) bootBroke(sessionStore(), useGameStore.getState()._bootAttempt); }}>
      <App />
    </ErrorBoundary>
  );
  const own = () => {
    if (invitedTo !== null || toOpenWorld) history.replaceState(null, '', location.pathname); // a refresh stays with it
    loadOwn();
    play();
  };
  if (nightSent !== null) {
    history.replaceState(null, '', location.pathname); // a refresh goes on with it, and does not begin it anew
    import('./night/openNight.ts').then(({ openNight }) => openNight(nightSent!), () => false).then((made) => { own(); if (!made) useGameStore.setState({ titleNotice: 'boot.nightLost' }); });
    return;
  }
  if (lawAsked !== null) {
    history.replaceState(null, '', location.pathname);
    import('./night/openLaw.ts').then(({ openLaw }) => openLaw(lawAsked!), () => false).then(own);
    return;
  }
  const code = invitedTo;
  if ((code !== null || toOpenWorld) && !bootNoteWaits(sessionStore())) {
    import('./net/boot.tsx').then(({ joinFromInvite }) => joinFromInvite(root, code, { play, home: own }), own);
  } else own();
}

function loadOwn() {
  bootWorld({ store: useGameStore, session: sessionStore(), saves: { listWorlds, readWorld, pruneEmptySlots, emptyPlaceholder } } as Parameters<typeof bootWorld>[0]);
}
