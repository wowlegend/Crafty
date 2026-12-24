// gearCompare.ts: what changes if this thing is worn instead of that one, over the stats of both: one that would be lost has its row too.

/** The order of the rows. */
const STAT_ORDER = ['strength', 'agility', 'intellect', 'armor'] as const;
export type Stat = (typeof STAT_ORDER)[number];
export type Stats = Readonly<Partial<Record<Stat, number>>>;

/** `value` is what you would have, `active` what you have now, `diff` the change. */
export const gearStatRows = (stats: Stats | null | undefined, worn: Stats | null | undefined) => STAT_ORDER.filter((key) => stats?.[key] !== undefined || worn?.[key] !== undefined).map((key) => {
  const value = stats?.[key] ?? 0, active = worn?.[key] ?? 0;
  return { key, value, active, diff: value - active };
});
