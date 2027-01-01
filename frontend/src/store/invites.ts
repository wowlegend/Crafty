// invites.ts: what asks somebody new to go and do a new thing, said one at a time. Three little ones, three stones out of the ground, a lantern by the gate and a
// dance came within one minute, and a player of 44 did none of them, for he no longer knew which was first (playtest, 1 Jan 2027).
import type { GameState } from './gameState.ts';

const INVITES: ReadonlySet<string> = new Set(['little.come', 'little.found', 'stones.first', 'mission.lanterns.heard', 'sent.can', 'dance.learnt', 'dance.learntMany', 'lawland.heard']);
/** From one to the next, ms; and the level from which a player knows their own way about. */
const APART_MS = 35_000, KNOWS = 9;
let last = -Infinity;
export const isInvite = (key: string | undefined) => !!key && INVITES.has(key);
/** How long one still has to wait, ms; 0 when it may be said now. */
export const inviteIn = (s: Pick<GameState, 'level'>, now = performance.now()) => (s.level >= KNOWS ? 0 : Math.max(0, last + APART_MS - now));
export const invited = (now = performance.now()) => { last = now; };
export const forgetInvites = () => { last = -Infinity; };
