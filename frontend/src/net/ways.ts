// ways.ts: what a friend is seen to do beside walking and fighting: what they ride, the pup at their heels, the hook they hang from. Each part of play tells its own player's here as a few whole numbers, and draws a friend's from the same ones; the session
// carries them when they change (net/partySync.ts). They come from another player's browser, so whoever draws one checks what it asks for.
// Alone, nobody asks for any of it.

/** `ride`: pets/ride.ts, `pup`: pets/petBrain.ts, `hold` and `hook`: travel/travel.ts, `glass`: missions/mirror/run.ts, `wyrm`: fishing/fishing.ts, `light`: night/bringLight.ts, `dance`: game/dances.ts. */
const WAYS = ['ride', 'pup', 'hold', 'hook', 'glass', 'wyrm', 'light', 'dance'] as const;
export type WayName = (typeof WAYS)[number];
/** Whole numbers: places in centimetres, turns in hundredths of a radian. */
export type Way = readonly number[];
export type Ways = Partial<Record<WayName, Way>>;

const MOST = 16;
export const isWayName = (v: unknown): v is WayName => (WAYS as readonly unknown[]).includes(v);
export const isWay = (v: unknown): v is Way => Array.isArray(v) && v.length > 0 && v.length <= MOST && v.every((n) => Number.isInteger(n) && Math.abs(n) < 1e9);

const told = new Map<WayName, () => Way | null>();
/** This player's own: asked ten times a second while a friend is there; null while there is nothing to see. */
export function tellsWay(name: WayName, read: () => Way | null) { told.set(name, read); }
export const waysTold = (): ReadonlyMap<WayName, () => Way | null> => told;

/** A length or a turn as it is told. */
export const cm = (v: number) => Math.round(v * 100);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** `b` seconds after `a` at the pace a told place is followed: ten times a second it is told, and drawn at every frame. */
export const soon = (dt: number, rate = 10) => 1 - Math.exp(-rate * Math.min(dt, 0.1));
export const turned = (from: number, to: number, k: number) => from + wrap(to - from) * k;
