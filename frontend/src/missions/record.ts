// record.ts: what the missions' rules read and move their records with.

/** `flags`, none of them set. */
export const unset = <Flag extends string>(flags: readonly Flag[]) => Object.fromEntries(flags.map((f) => [f, false])) as Record<Flag, false>;
/** Whether a record from a save or a friend can be read at all. */
export const readable = <Raw>(raw: Raw): raw is NonNullable<Raw> => !!raw && typeof raw === 'object' && !Array.isArray(raw);
/** A whole number from 1 to `most`, or 0 for anything else. */
export const whole = (v: unknown, most: number) => (Number.isInteger(v) && (v as number) > 0 ? Math.min(v as number, most) : 0);
export const set = <Story extends object>(s: Story, flag: keyof Story): Story => (s[flag] ? s : { ...s, [flag]: true });
