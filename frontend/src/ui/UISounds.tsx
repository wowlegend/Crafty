import { useEffect, useRef } from 'react';
import { useGameStore } from '../store/useGameStore.jsx';
import { useGameSounds } from '../audio/SoundManager.jsx';
import { isAnyPanelOpen } from './panelState.ts';

/** The soft open and close of the panels. A step from one to the next is neither. */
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
