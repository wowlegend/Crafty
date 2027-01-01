import React, { useEffect } from 'react';
import { KEY_MAP } from '../game/keyMap.ts';
import { useT, type Line } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { Key } from './primitives/index.ts';
import { getInput } from '../input/inputState.ts';
import { keyOf } from '../input/bindings.ts';
import { padForKey, usePad } from '../input/pad.ts';

// The first controls: the keys a new player needs, in one line over the belt, once. A key leaves it once it has been used, and the line goes with the
// last of the three that play the game. The whole list is a page of the menu (ui/ControlsPanel.tsx).
const ESSENTIALS: readonly (readonly [key: string, Line])[] = [['WASD', 'controls.move'], ['LMB', 'controls.short.attack'], ['RMB', 'controls.short.use'],
  ['Tab', 'controls.short.character'], ['J', 'controls.short.journal'], ['H', 'controls.short.all']];
const ESSENTIAL_ROWS = ESSENTIALS.filter(([key]) => KEY_MAP.some((r) => r.key === key));

/** Which of them a press is. */
const PRESSED: Readonly<Record<string, string>> = { KeyW: 'WASD', KeyA: 'WASD', KeyS: 'WASD', KeyD: 'WASD', Tab: 'Tab', KeyJ: 'J', KeyH: 'H', 0: 'LMB', 2: 'RMB',
  KeyT: 'LMB', KeyF: 'RMB', Digit1: 'RMB', Digit2: 'RMB', Digit3: 'RMB', Digit4: 'RMB' }; // a controller's great blow and its spells are these keys
const TO_PLAY = ['WASD', 'LMB', 'RMB'];
/** How long the line outlives the last key it was for. */
const LEAVES_MS = 700;

export const ControlsCard = React.memo(({ used = [] }: { used?: readonly string[] }) => {
  const t = useT();
  const pad = usePad();
  return (
    <div data-testid="controls-card" className="keys-card halo">
      {ESSENTIAL_ROWS.filter(([key]) => !pad || padForKey(key)).map(([key, labelKey]) => (
        <span key={key} data-controls-key={key} data-used={used.includes(key) || undefined}><Key>{key}</Key>{t(labelKey)}</span>
      ))}
    </div>
  );
});

/** How long the first-run card stays on screen in play. */
export const CARD_ON_SCREEN_MS = 20000;

// A profile that has not opened the controls (H) sees the card for its first CARD_ON_SCREEN_MS of play with the card on
// screen: time paused or in a panel does not count, since the card is mounted only while the HUD is. A keyboard's only.
export const ControlsCardUntilSeen = React.memo(() => {
  const seen = useGameStore((s) => s.controlsSeen);
  const done = useGameStore((s) => s.controlsCardDone);
  const atSea = useGameStore((s) => s.shipState === 'wheel' || s.shipState === 'gun'); // the ship says her own keys there, in the same place
  const showing = !seen && !done && !atSea;
  useEffect(() => {
    if (!showing) return undefined;
    const since = Date.now();
    const left = Math.max(0, CARD_ON_SCREEN_MS - useGameStore.getState().controlsCardMs);
    const id = setTimeout(() => useGameStore.getState().markControlsCardDone(), left);
    return () => { clearTimeout(id); useGameStore.getState().addControlsCardMs(Date.now() - since); };
  }, [showing]);
  const used = useGameStore((s) => s.controlsUsed);
  useEffect(() => {
    if (!showing) return undefined;
    const press = (e: KeyboardEvent | MouseEvent) => useGameStore.getState().markControlUsed(PRESSED['code' in e ? keyOf(e) : e.button]);
    window.addEventListener('keydown', press, true);
    window.addEventListener('mousedown', press, true);
    // A stick says nothing when it is moved: it is looked at.
    const stick = setInterval(() => { if (getInput().stick) useGameStore.getState().markControlUsed('WASD'); }, 200);
    return () => { clearInterval(stick); window.removeEventListener('keydown', press, true); window.removeEventListener('mousedown', press, true); };
  }, [showing]);
  const learned = TO_PLAY.every((key) => used.includes(key));
  useEffect(() => {
    if (!showing || !learned) return undefined;
    const id = setTimeout(() => useGameStore.getState().markControlsCardDone(), LEAVES_MS);
    return () => clearTimeout(id);
  }, [showing, learned]);
  return showing ? <ControlsCard used={used} /> : null;
});
