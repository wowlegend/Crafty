import { useEffect } from 'react';
import { useGameSounds } from '../audio/SoundManager';
import { EVENTS, on } from '../game/eventBus.ts';
import { isBloodNight } from '../game/bloodMoon.ts';
import { useGameStore } from '../store/useGameStore';

/** The horn at nightfall, a blood moon's own among them, and the chime at dawn: on the clock's own word that the hour has passed, since `isDay` also
 *  turns as a world is loaded into the night. */
export default function DayNightAudio() {
  const { playSiegeHorn, playBloodHorn, playDawnChime } = useGameSounds();

  useEffect(() => {
    const horn = (night: number) => (isBloodNight(useGameStore.getState().worldSeed ?? 0, night) ? playBloodHorn : playSiegeHorn)?.();
    const offs = [on(EVENTS.nightfall, horn), on(EVENTS.dawn, () => playDawnChime?.())];
    return () => { for (const off of offs) off(); };
  }, [playSiegeHorn, playBloodHorn, playDawnChime]);

  return null;
}
