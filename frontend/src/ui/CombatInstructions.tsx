import React, { useEffect } from 'react';
import { KEY_MAP } from '../game/keyMap.ts';
import { useT, type Line } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { Key } from './primitives/index.ts';
import { padForKey, usePad } from '../input/pad.ts';

// The first-run controls: the keys a new player needs before anything else, in one line over the belt, once. Each is a
// KEY_MAP key, so a rebinding or a removal shows here. The whole list is a page of the menu (H, ui/ControlsPanel.jsx).
const ESSENTIALS: readonly (readonly [key: string, Line])[] = [['WASD', 'controls.move'], ['LMB', 'controls.short.attack'], ['RMB', 'controls.short.use'],
  ['Tab', 'controls.short.character'], ['J', 'controls.short.journal'], ['H', 'controls.short.all']];
const ESSENTIAL_ROWS = ESSENTIALS.filter(([key]) => KEY_MAP.some((r) => r.key === key));

export const ControlsCard = React.memo(() => {
  const t = useT();
  const pad = usePad();
  return (
    <div data-testid="controls-card" className="keys-card halo">
      {ESSENTIAL_ROWS.filter(([key]) => !pad || padForKey(key)).map(([key, labelKey]) => (
        <span key={key} data-controls-key={key}><Key>{key}</Key>{t(labelKey)}</span>
      ))}
    </div>
  );
});

/** How long the first-run card stays on screen in play. */
export const CARD_ON_SCREEN_MS = 30000;

// A profile that has not opened the controls (H) sees the card for its first CARD_ON_SCREEN_MS of play with the card on
// screen: time paused or in a panel does not count, since the card is mounted only while the HUD is. A keyboard's only.
export const ControlsCardUntilSeen = React.memo(() => {
  const seen = useGameStore((s) => s.controlsSeen);
  const done = useGameStore((s) => s.controlsCardDone);
  const showing = !seen && !done;
  useEffect(() => {
    if (!showing) return undefined;
    const since = Date.now();
    const left = Math.max(0, CARD_ON_SCREEN_MS - useGameStore.getState().controlsCardMs);
    const id = setTimeout(() => useGameStore.getState().markControlsCardDone(), left);
    return () => { clearTimeout(id); useGameStore.getState().addControlsCardMs(Date.now() - since); };
  }, [showing]);
  return showing ? <ControlsCard /> : null;
});
