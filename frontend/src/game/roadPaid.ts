// roadPaid.ts: the lanterns of a day's road that this player has been paid for (missions/lanterns/run.ts): each pays in full once a day.
export interface RoadPaid { readonly day: number; readonly lit: number; /** Lanterns past the fifth count on here: the most that were lit that day, over all its roads. */ readonly far?: number; /** The least time all five took them that day, seconds. */ readonly best?: number }
const DAYS = 1e6, LANTERNS = 5, FURTHEST = 50;

/** From a save: anything may stand in it. */
export function livePaid(raw: unknown): RoadPaid | null {
  const { day, lit, best, far } = (raw && typeof raw === 'object' ? raw : {}) as { [K in keyof RoadPaid]?: unknown };
  return Number.isInteger(day) && Number.isInteger(lit) && (day as number) > 0 && (lit as number) > 0 ? { day: Math.min(day as number, DAYS), lit: Math.min(lit as number, LANTERNS), ...(Number.isInteger(far) && (far as number) > LANTERNS && { far: Math.min(far as number, FURTHEST) }), ...(Number.isInteger(best) && (best as number) > 0 && { best: Math.min(best as number, 86400) }) } : null;
}
