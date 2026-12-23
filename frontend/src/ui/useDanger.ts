import { useGameStore } from '../store/useGameStore';
import { useActiveInput } from '../input/useActiveInput.ts';
import { isPlayPaused } from '../game/worldClock.ts';
import { dangerNow } from '../game/lowHealth';

/** The danger the player feels now, 0 to 1, for the red edge and the heartbeat: none on the title, and none while play
 *  is paused, when health stands still and a beat behind Settings would go on for as long as the panel is open. */
export function useDanger() {
  const active = useActiveInput();
  return useGameStore((s) => (s.gameStarted && !isPlayPaused(s, active) ? dangerNow(s) : 0));
}
