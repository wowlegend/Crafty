// stars.ts: stars fall at night. One comes down a few hundred metres off with a tail across the sky, and lies where it fell under a thread of light
// until the sun is well up. Whoever gets there has it: their health and magic whole, coins, and with every third one a rune.
import { act, onAct, worldHears } from '../../net/role.ts';
import { me } from '../../net/players.ts';
import { owe } from '../../powers/book.ts';
import { getClimateSeed, surfaceBlockAt } from '../../world/climate.ts';
import { nearestLandmark } from '../../world/shrines.ts';
import { HEARTH_BRAZIER } from '../../world/homeAnchor.ts';
import type { GameState } from '../../store/gameState.ts';
import type { MissionDeps } from '../types.ts';
import { sitesHere } from '../ward.ts';
import type { Shared } from './kind.ts';
import { nightOf, starsLie, starsNear, type Star } from './starFalls.ts';

/** How far off one is seen to fall, told of, and picked up, metres. */
export const STAR_SEEN_M = 1100;
const TOLD_M = 520, TAKE_M = 2.4;
/** Its fall, ms. */
export const FALL_MS = 2700;
const COINS = 45, XP = 60, MAKE_A_RUNE = 3;
/** Not in a new player's first night, and not this near the fire. */
const FIRST_NIGHT = 2, HOME_M = 90, SITE_M = 70;
const AGAIN_M = 60;

export const lies = (x: number, z: number): number | null => {
  if (Math.hypot(x - HEARTH_BRAZIER.x, z - HEARTH_BRAZIER.z) < HOME_M) return null;
  for (const s of Object.values(sitesHere())) if (s && Math.hypot(x - s.x, z - s.z) < SITE_M) return null;
  if (nearestLandmark(x, z, 2)) return null; // it would lie inside one
  const here = surfaceBlockAt(x, z);
  if (here.isWater || here.stack) return null; // nor on a rock that nobody climbs
  for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]] as const) { const there = surfaceBlockAt(x + dx, z + dz); if (there.isWater || Math.abs(there.groundY - here.groundY) > 1.6) return null; }
  return here.groundY + 0.5;
};

export function makeStars({ getState, setState, now }: Pick<MissionDeps<GameState>, 'getState' | 'setState' | 'now'>, { say, sound, away }: Pick<Shared, 'say' | 'sound' | 'away'>) {
  let near: readonly Star[] = [], from: { x: number; z: number; night: number; seed: number } | null = null;
  /** When each was seen to begin its fall, on the world's clock; one that already lay there is -Infinity. */
  const fell = new Map<string, number>(), taken = new Map<string, number>();
  const landed = new Set<string>();

  const record = () => ((getState().missions as Record<string, unknown> | undefined)?.stars ?? {}) as Readonly<Record<string, unknown>>;
  const mine = (s: Star) => record()[s.key] === true;
  onAct('missions.stars', (args, by) => {
    const key = args?.key, night = nightOf(getState().gameTime ?? 0);
    if (typeof key !== 'string' || record()[key] === true) return;
    const s = starsNear(getClimateSeed(), night, by.x, by.z, TAKE_M + 6, lies).find((q) => q.key === key);
    if (!s || (getState().gameTime ?? 0) < s.falls) return;
    // Only this night's are kept.
    const kept = Object.fromEntries(Object.entries(record()).filter(([k]) => k.startsWith(`${night}:`)));
    setState({ missions: { ...getState().missions, stars: { ...kept, [key]: true } } });
  });

  return {
    /** The night's stars in sight: a new list when one comes or goes. */
    near: () => near,
    /** How long since it began to fall, ms: below 0 for one that has not; and since it was taken, or -1. */
    age: (s: Star) => { const at = fell.get(s.key); return at === undefined ? -1 : now() - at; },
    gone: (s: Star) => { const at = taken.get(s.key); return at === undefined ? -1 : now() - at; },
    /** The nearest that lies on the ground, of those told of. */
    lying(p: { x: number; z: number }): Star | null {
      let best: Star | null = null, far = TOLD_M;
      for (const s of near) { const d = Math.hypot(p.x - s.x, p.z - s.z); if (landed.has(s.key) && !taken.has(s.key) && !mine(s) && d < far) { best = s; far = d; } }
      return best;
    },
    /** Four times a second. */
    tick() {
      const st = getState(), t = st.gameTime ?? 0, p = me(), night = nightOf(t), seed = getClimateSeed(), out = starsLie(t) && (st.nightCount ?? 0) >= FIRST_NIGHT && worldHears('missions.stars');
      if (!out) { if (near.length) near = []; from = null; return; }
      if (!from || from.night !== night || from.seed !== seed || away(p, from) > AGAIN_M) {
        from = { x: p.x, z: p.z, night, seed };
        const next = starsNear(seed, night, p.x, p.z, STAR_SEEN_M, lies).filter((s) => !mine(s) || taken.has(s.key));
        if (next.length !== near.length || next.some((s, i) => s.key !== near[i]!.key)) near = next;
      }
      for (const s of near) {
        const d = away(p, s);
        if (t >= s.falls && !fell.has(s.key)) {
          const late = t - s.falls > 12; // it came down while this page was not looking
          fell.set(s.key, late ? -Infinity : now());
          if (late) landed.add(s.key);
          else if (d < TOLD_M) { say('star.falls'); sound('starFall', { x: s.x + s.dx * 60, y: s.y + 50, z: s.z + s.dz * 60 }, 1, 700); }
        }
        if (fell.has(s.key) && !landed.has(s.key) && now() - fell.get(s.key)! > FALL_MS) { landed.add(s.key); if (d < TOLD_M) sound('crustCrack', s, 0.7, 420); }
        if (landed.has(s.key) && !mine(s) && d < TAKE_M && Math.abs(p.y - s.y) < 3 && st.isAlive !== false) act('missions.stars', { key: s.key });
      }
    },
    /** The record moved, here or on the leader: whoever is by it has it too. */
    changed(before?: GameState['missions']) {
      const was = (before as Record<string, unknown> | undefined)?.stars as Record<string, unknown> | undefined, p = me();
      for (const s of near) {
        if (!mine(s) || was?.[s.key] === true || taken.has(s.key)) continue;
        taken.set(s.key, now());
        if (away(p, s) > 40) continue;
        getState().addCoins?.(COINS); getState().grantXP?.(XP, 'Quest');
        const st = getState(), n = (st.travelGear.stars ?? 0) + 1; // after the pay: a new level is a longer bar to fill
        setState({ ...(st.isAlive !== false && { playerHealth: st.maxHealth ?? st.playerHealth, mana: st.maxMana ?? st.mana }), travelGear: { ...st.travelGear, stars: n } } as Partial<GameState>);
        sound('starTaken', s, 1, 40);
        if (n % MAKE_A_RUNE === 0) { const now_ = getState(); setState({ runeBook: owe(now_.runeBook, now_.level) }); say('star.rune'); say('notice.rune', { key: 'K' }); }
        else say(n % MAKE_A_RUNE === 1 ? 'star.taken.two' : 'star.taken.one', { coins: COINS });
      }
    },
    reset() { near = []; from = null; fell.clear(); taken.clear(); landed.clear(); },
  };
}
export type Stars = ReturnType<typeof makeStars>;
