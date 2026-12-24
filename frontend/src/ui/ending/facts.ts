// facts.ts — what the ending tells of this player's journey, read from what the game already keeps. Pure.
import { nightsSurvived } from '../../game/bloodMoon.ts';
import type { IconName } from '../primitives/Icon.tsx';

export interface Journey {
  nightCount?: number;
  isDay?: boolean;
  level?: number;
  litShrines?: readonly string[];
  missions?: Record<string, { done?: boolean } | undefined>;
  questState?: { stats?: { kills?: number } } | null;
  squad?: ReadonlyArray<{ type: string }>;
  pup?: { name: string | null } | null;
}

/** One fact: its icon, its number, and the key of its label (`.one` or `.other` where `counted`), or in place of the
 *  number the one at the player's side: the pup, by its name, or the creature that has been with them longest. */
export interface Fact { id: string; icon: IconName; n?: number; counted?: boolean; friend?: { name: string | null } | { type: string } }

const ROW = 5;
const whole = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** Only what happened: a player who lit no shrine is not told so. */
export function journeyFacts(s: Journey): Fact[] {
  const counts: Array<Fact & { n: number }> = [
    { id: 'nights', icon: 'moon', n: whole(nightsSurvived(s)), counted: true },
    { id: 'level', icon: 'star', n: whole(s.level) },
    { id: 'slain', icon: 'sword', n: whole(s.questState?.stats?.kills), counted: true },
    { id: 'missions', icon: 'trophy', n: Object.values(s.missions ?? {}).filter((m) => m?.done === true).length, counted: true },
    { id: 'shrines', icon: 'shrine', n: s.litShrines?.length ?? 0, counted: true },
  ];
  const facts: Fact[] = counts.filter((f) => f.n > 0);
  const friend = s.pup ?? s.squad?.[0];
  if (friend) facts.push({ id: 'friend', icon: 'paw', friend });
  // Five stand in one row on a phone; past that the shrines are the ones to go.
  return facts.length > ROW ? facts.filter((f) => f.id !== 'shrines') : facts;
}
