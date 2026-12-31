// countPlay.ts: which moments of play are counted (utils/counts.ts), and nothing of whose they are.
import { EVENTS, on } from '../game/eventBus.ts';
import { listWorlds } from '../game/worldSaves.ts';
import { invitedTo, nightSent, toOpenWorld } from '../net/invited.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { count, startCounts } from '../utils/counts.ts';

const LOOKS_MS = 5000, TEN_MIN_MS = 600_000;

export function countPlay() {
  startCounts(() => listWorlds().length > 0);
  if (invitedTo !== null || nightSent !== null) count('came');
  if (toOpenWorld) count('open');
  on(EVENTS.mobKill, () => count('blow'));
  on(EVENTS.dawn, () => { if (useGameStore.getState().gameStarted) count('dawn'); });
  let played = 0;
  const looks = setInterval(() => {
    const s = useGameStore.getState();
    if (s.worldDrawn) count('drawn');
    if (s.lords?.marks.length) count('lord');
    if (!s.gameStarted || document.visibilityState === 'hidden') return;
    count('played');
    if ((played += LOOKS_MS) < TEN_MIN_MS) return;
    count('ten');
    if (s.lords?.marks.length) clearInterval(looks);
  }, LOOKS_MS);
}
