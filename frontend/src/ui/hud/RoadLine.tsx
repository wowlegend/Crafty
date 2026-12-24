// RoadLine.tsx: the one line that says what to do now (road.ts), and beside it the great ring as far as it is mended.
import { useEffect, useState } from 'react';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT, type Line } from '../../i18n/i18n.ts';
import type { GameState } from '../../store/gameState.ts';
import { mended, PIECES } from '../../game/story.ts';
import { HUB_FIRE } from '../../world/hubLayout.ts';
import { Icon } from '../primitives/index.ts';
import { goalOf, settled, type Traveller } from '../../game/road.ts';

/** How near the fire is by it, metres. */
export const BY_FIRE_M = 12;
/** The line for where the player is on the road, or null when the road has nothing to say. */
export function roadLine(s: Traveller & Pick<GameState, 'isDay' | 'playerPosition' | 'hearthFlame' | 'dawnRush' | 'siege'>): Line | null {
  const goal = goalOf(s);
  if (!goal || goal === 'fight' || goal === 'free') return null;
  // Nothing rises over a fire that is being fought for (missions/mend/ring.ts).
  if (goal !== 'night' && !(goal === 'home' && s.siege && !s.siege.broken)) return `road.${goal}`;
  if (s.hearthFlame === 0) return 'road.night.out';
  if (!s.isDay) return 'road.night.dark';
  if (s.dawnRush) return 'road.night.falls';
  const p = s.playerPosition;
  return p && Math.hypot(p.x - HUB_FIRE.x, p.z - HUB_FIRE.z) < BY_FIRE_M ? 'road.night.here' : 'road.night';
}

/** The ring's six pieces as they stand (missions/mend/ring.ts JOINT), from its foot up, a side at a time. */
const TURN: Readonly<Record<(typeof PIECES)[number], number>> = { bell: 5, mirror: 0, pup: 4, tower: 1, maps: 3, giant: 2 };
const arc = (k: number) => {
  const a = Math.PI / 2 - k * (Math.PI / 3) - 0.13, b = a - Math.PI / 3 + 0.26, at = (r: number, w: number) => `${(16 + Math.cos(w) * r).toFixed(2)} ${(16 + Math.sin(w) * r).toFixed(2)}`;
  return `M${at(14, a)}A14 14 0 0 0 ${at(14, b)}L${at(9, b)}A9 9 0 0 1 ${at(9, a)}Z`;
};
export const ARCS = PIECES.map((id) => ({ id, d: arc(TURN[id]) }));

export function RingGlyph({ size = 22 }: { size?: number }) {
  const t = useT();
  const missions = useGameStore((s) => s.missions);
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className="ring-glyph" role="img" aria-label={t('road.pieces', { n: mended(missions) })} data-testid="ring-glyph" data-mended={mended(missions)}>
      {ARCS.map(({ id, d }) => <path key={id} d={d} data-on={missions?.[id]?.done === true || undefined} />)}
    </svg>
  );
}

/** The road's line now, asked twice a second: where the player stands is no store write of its own. */
export function useRoadLine(): Line | null {
  const [line, setLine] = useState(() => roadLine(useGameStore.getState()));
  useEffect(() => {
    const ask = () => setLine(roadLine(useGameStore.getState()));
    ask();
    const id = setInterval(ask, 500);
    return () => clearInterval(id);
  }, []);
  return line;
}

/** The Hearth's fire while the dark is at it, a coal for each quarter it still has (night/hearthFlame.ts). */
export function FireLeft() {
  const t = useT();
  const left = useGameStore((s) => (s.siege && s.hearthLit !== false ? Math.round((s.hearthFlame ?? 1) * 4) : null));
  return left === null ? null : (
    <div className="fire-left" data-testid="fire-left" data-left={left} role="img" aria-label={t('road.fire', { n: left })}>
      <Icon name="fire" size={16} />{[0, 1, 2, 3].map((i) => <i key={i} data-on={i < left || undefined} />)}
    </div>
  );
}

export function RoadLine({ line }: { line: Line }) {
  const t = useT();
  const rings = useGameStore(settled);
  return <>{rings && <RingGlyph />}<span data-testid="road-line" data-road={line}>{t(line)}</span></>;
}
