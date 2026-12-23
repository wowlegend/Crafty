import { useEffect } from 'react';
import { useGameSounds } from '../audio/SoundManager';
import { EVENTS, on } from '../game/eventBus.ts';
import { isBloodNight } from '../game/bloodMoon.ts';
import { useGameStore } from '../store/useGameStore';

/**
 * DayNightAudio — the one-shot audio for the day/night crossings: the siege horn at nightfall (a blood moon has a
 * horn of its own) and the dawn chime at dawn.
 * Both ride the bus events the clock emits on a real crossing (store setGameTime), never the isDay edge, which a load
 * into night also flips: a load must not sound the horn (W3-A N5). Renders nothing.
 */
export default function DayNightAudio() {
  const { playSiegeHorn, playBloodHorn, playDawnChime } = useGameSounds();

  useEffect(() => {
    const horn = (night: number) => (isBloodNight(useGameStore.getState().worldSeed ?? 0, night) ? playBloodHorn : playSiegeHorn)?.();
    const offs = [on(EVENTS.nightfall, horn), on(EVENTS.dawn, () => playDawnChime?.())];
    return () => { for (const off of offs) off(); };
  }, [playSiegeHorn, playBloodHorn, playDawnChime]);

  return null;
}
