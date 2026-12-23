import { useEffect } from 'react';
import { useGameSounds } from '../SoundManager.jsx';
import { EVENTS, on } from '../game/eventBus.ts';

/**
 * DayNightAudio — the one-shot audio for the day/night crossings: the siege horn at nightfall and the dawn chime at dawn.
 * Both ride the bus events the clock emits on a real crossing (store setGameTime), never the isDay edge, which a load
 * into night also flips: a load must not sound the horn (W3-A N5). Renders nothing.
 */
export default function DayNightAudio() {
  const { playSiegeHorn, playDawnChime } = useGameSounds();

  useEffect(() => {
    const offs = [on(EVENTS.nightfall, () => playSiegeHorn?.()), on(EVENTS.dawn, () => playDawnChime?.())];
    return () => { for (const off of offs) off(); };
  }, [playSiegeHorn, playDawnChime]);

  return null;
}
