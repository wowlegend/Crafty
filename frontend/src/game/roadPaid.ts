// roadPaid.ts: the lanterns of a day's road that this player has been paid for (missions/lanterns/run.ts): each pays in full once a day.
export interface RoadPaid { readonly day: number; readonly lit: number }
const DAYS = 1e6, LANTERNS = 5;

/** From a save: anything may stand in it. */
export function livePaid(raw: unknown): RoadPaid | null {
  const { day, lit } = (raw && typeof raw === 'object' ? raw : {}) as { day?: unknown; lit?: unknown };
  return Number.isInteger(day) && Number.isInteger(lit) && (day as number) > 0 && (lit as number) > 0 ? { day: Math.min(day as number, DAYS), lit: Math.min(lit as number, LANTERNS) } : null;
}
