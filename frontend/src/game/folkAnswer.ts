// folkAnswer.ts: nobody can hurt the people of this land, and whoever swings at one gets an answer: a word, and at the fourth blow a few coins from
// somebody who thinks they need them more. Said by the swinger's own page alone.
import { isDefeated } from '../combat/tiers.ts';
import type { Mob } from '../ecs/entity.ts';
import type { GameState } from '../store/gameState.ts';
import type { Point } from '../types/place.ts';

const REACH_M = 2.7, COS = 0.55, AGAIN_MS = 700, FORGETS_MS = 30_000, SAYS_MS = 2600, GIFT = 5;
export type Answer = 'settler.struck.0' | 'settler.struck.1' | 'settler.struck.2' | 'settler.struck.gift' | 'settler.struck.empty';
interface Said { line: Answer; blows: number; at: number; gave: boolean }
const said = new WeakMap<object, Said>();

/** What it is saying to whoever struck it, or null. */
export const answerOf = (e: object, now: number): Answer | null => { const s = said.get(e); return s && now - s.at < SAYS_MS ? s.line : null; };

/** A blade from `at` along `dir`: the nearest neighbour or settler in its way answers. `fights`: something wants a fight, and nobody minds a stray blow. */
export function swingAtFolk(all: Iterable<Mob>, at: Point, dir: Point, now: number, s: Pick<GameState, 'addCoins' | 'triggerGPUSparks' | 'playSpatialSound'>, fights: boolean) {
  const flat = Math.hypot(dir.x, dir.z);
  if (!flat || fights) return;
  let best: Mob | null = null, off = REACH_M;
  for (const e of all) {
    if (e.type !== 'villager' || isDefeated(e) || Math.abs(e.position.y - at.y) > 2.4) continue;
    const dx = e.position.x - at.x, dz = e.position.z - at.z, d = Math.hypot(dx, dz);
    if (d < off && (dx * dir.x + dz * dir.z) / ((d || 1) * flat) > COS) { off = d; best = e; }
  }
  if (!best) return;
  const was = said.get(best), blows = was && now - was.at < FORGETS_MS ? was.blows + (now - was.at > AGAIN_MS ? 1 : 0) : 1;
  if (was && blows === was.blows) return;
  const gives = blows >= 4 && !was?.gave, line: Answer = gives ? 'settler.struck.gift' : blows >= 4 ? 'settler.struck.empty' : (['settler.struck.0', 'settler.struck.1', 'settler.struck.2'] as const)[blows - 1]!;
  said.set(best, { line, blows, at: now, gave: gives || !!was?.gave });
  best.speaksUntil = now + SAYS_MS;
  const p = best.position;
  s.triggerGPUSparks?.({ x: p.x, y: p.y + 0.5, z: p.z }, '#E8D3A0', 10, 'physical');
  s.playSpatialSound?.('land:grass', [p.x, p.y, p.z], 0.9, 24);
  if (gives) s.addCoins?.(GIFT);
}
