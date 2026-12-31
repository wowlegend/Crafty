// roadPaid.ts: the lanterns of a day's own road that this player has been paid for (missions/lanterns/run.ts): each pays in full once. `lit` is 0 for one who has only been on others.
export interface RoadPaid { readonly day: number; readonly lit: number; /** Lanterns past the fifth count on here: the most that were lit that day, over all its roads. */ readonly far?: number; /** The least time all five took them that day, seconds. */ readonly best?: number; /** The most lanterns they ever lit in one go, on any day: it opens places for relics (game/relics.ts). */ readonly most?: number; /** The last day a lord's relic was theirs: one a day, whichever road he was on. */ readonly relic?: number }
const DAYS = 1e6, LANTERNS = 5, FURTHEST = 50;

/** From a save: anything may stand in it. */
export function livePaid(raw: unknown): RoadPaid | null {
  const { day, lit, best, far, most, relic } = (raw && typeof raw === 'object' ? raw : {}) as { [K in keyof RoadPaid]?: unknown };
  return Number.isInteger(day) && Number.isInteger(lit) && (day as number) >= 0 && ((lit as number) > 0 || lit === 0 && Number.isInteger(most) && (most as number) > 0) ? { day: Math.min(day as number, DAYS), lit: Math.min(lit as number, LANTERNS), ...(Number.isInteger(far) && (far as number) > LANTERNS && { far: Math.min(far as number, FURTHEST) }), ...(Number.isInteger(best) && (best as number) > 0 && { best: Math.min(best as number, 86400) }), ...(Number.isInteger(relic) && (relic as number) > 0 && { relic: Math.min(relic as number, DAYS) }), most: Math.min(Math.max(...[most, far, lit].map((n) => (Number.isInteger(n) ? n as number : 0))), FURTHEST) } : null;
}
