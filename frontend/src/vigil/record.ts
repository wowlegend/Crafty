// record.ts: the world's record of a night that is held (game/vigil.ts), as it may be read: a friend's page has it from the leader's.
import { sanitize, type Vigil } from '../game/vigil.ts';
import type { GameState } from '../store/gameState.ts';
import { useGameStore } from '../store/useGameStore.tsx';

let raw: unknown, read: Vigil | null = null;
/** Checked once each time it changes. */
export function vigilOf(s: Pick<GameState, 'vigil'> = useGameStore.getState()): Vigil | null {
  if (s.vigil !== raw) { raw = s.vigil; read = sanitize(s.vigil); }
  return read;
}
