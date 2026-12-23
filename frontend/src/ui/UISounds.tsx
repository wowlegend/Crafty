import { useEffect, useRef } from 'react';
import { useGameStore } from '../store/useGameStore.jsx';
import { useGameSounds } from '../SoundManager.jsx';
import { isAnyPanelOpen } from './panelState.ts';

/**
 * UISounds -- the soft open and close of the panels, every one of them (ui/panelState.js). A step from one panel to the
 * next, by a tab or a button, is neither: a panel is up before it and after it. Capture-safe: audio is null under capture.
 */
export default function UISounds() {
  const open = useGameStore(isAnyPanelOpen);
  const { playUIOpen, playUIClose } = useGameSounds();
  const prev = useRef(open);
  useEffect(() => {
    if (open && !prev.current) playUIOpen?.();
    else if (!open && prev.current) playUIClose?.();
    prev.current = open;
  }, [open, playUIOpen, playUIClose]);
  return null;
}
