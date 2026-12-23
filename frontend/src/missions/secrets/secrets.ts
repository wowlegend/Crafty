// secrets.ts: what the statues between the missions hold (owl.ts), in the running game. No card, no needle on the compass:
// a player finds one by looking. How far each has been found is the world's, in the missions' records' `secrets` by the
// statue's place; what it gives is each player's own.
import { act, leadsWorld, onAct } from '../../net/role.ts';
import { anyPlayerWithin, me, players } from '../../net/players.ts';
import { isDuskApproaching } from '../../game/dayPhase.ts';
import { owe } from '../../powers/book.ts';
import type { GameState } from '../../store/gameState.ts';
import type { Flat } from '../../types/place.ts';
import type { MissionDeps } from '../types.ts';
import type { Line, Vars } from '../../i18n/i18n.ts';
import { BURROW, EYES, HOME, OPEN, RISE_MS, STARTLE_M, foundOf, fromOwl, hidesOf, mouseAt } from './owl.ts';
import { statuesNear, type Statue } from './statues.ts';

/** How far off an owl's eyes are drawn; how near one is watched for a player at the mouse; who is told and paid; the chest's reach. */
const SEEN_M = 240, WATCH_M = 60, HERE_M = 70, ASLEEP_M = 15, OPEN_M = 2.6;
/** How far a player goes before the owls about them are looked for again. */
const AGAIN_M = 24;
/** How long the mouse sits before it can be startled again. */
const CATCH_BREATH_MS = 600;
const COINS = 60, XP = 80;

export interface Owl extends Statue { hides: Flat[]; burrow: Flat }

export type Secrets = ReturnType<typeof makeSecrets>;
export function makeSecrets({ getState, setState, now }: Pick<MissionDeps<GameState>, 'getState' | 'setState' | 'now'>) {
  const known = new Map<string, Owl>(), hinted = new Set<string>();
  let from: Flat | null = null, near: readonly Owl[] = [];
  let told: Record<string, number> = {}; // what this browser has shown of each
  let moved: Record<string, number> = {}; // when it saw each last move, on the world's clock

  const record = () => (getState().missions?.secrets ?? {}) as Readonly<Record<string, unknown>>;
  const found = (key: string) => foundOf(record()[key]);
  const awake = () => { const s = getState(); return s.isDay === false || isDuskApproaching(s.gameTime, true); };
  const owlOf = (s: Statue): Owl => {
    let o = known.get(s.key);
    if (!o) known.set(s.key, o = { ...s, hides: hidesOf(s), burrow: fromOwl(s, BURROW) });
    return o;
  };
  const owls = (at: Flat, reach: number) => statuesNear(at, reach, ['owl']).map(owlOf);
  const since = (key: string) => now() - (moved[key] ?? -1e9);
  const away = (p: Flat, q: Flat) => Math.hypot(p.x - q.x, p.z - q.z);
  const say = (key: Line, vars?: Vars) => getState().addNotification?.(key, 'quest', vars && { vars });
  const mouse = (o: Owl) => mouseAt(o.hides, o.burrow, Math.min(found(o.key), HOME), since(o.key));
  /** The owl whose chest is up, shut and in reach of the player. */
  const chestHere = () => near.find((o) => found(o.key) === HOME && since(o.key) > RISE_MS && away(me(), o.burrow) < OPEN_M) ?? null;

  const move = (key: string, n: number) => setState({ missions: { ...getState().missions, secrets: { ...record(), [key]: n } } });
  onAct('missions.secrets', (args, by) => {
    const key = args?.key;
    if (typeof key !== 'string' || found(key) !== HOME) return;
    if (!statuesNear(by, WATCH_M, ['owl']).some((s) => s.key === key && away(by, fromOwl(s, BURROW)) < OPEN_M + 5)) return;
    // The first owl a world gives up keeps a rune, those after it coins.
    move(key, Object.values(record()).some((n) => n === OPEN) ? OPEN + 1 : OPEN);
  });

  const pay = (n: number) => {
    const s = getState();
    if (n === OPEN) { setState({ runeBook: owe(s.runeBook, s.level) }); say('secret.owl.rune'); say('notice.rune', { key: 'K' }); } else { s.addCoins?.(COINS); say('secret.owl.coins', { coins: COINS }); }
    s.grantXP?.(XP, 'Quest');
  };

  return {
    awake, found, since, mouse,
    /** The owls in sight: a new list when one comes or goes. */
    near: () => near,
    use() { const o = chestHere(); return !!o && act('missions.secrets', { key: o.key }); },
    offer: (): Line | null => (chestHere() ? 'act.chest' : null),
    /** Four times a second. */
    tick() {
      const p = me();
      if (!from || away(p, from) > AGAIN_M) {
        from = { x: p.x, z: p.z };
        const next = owls(p, SEEN_M);
        if (next.length !== near.length || next.some((o, i) => o !== near[i])) near = next;
      }
      if (!near.length && players().length < 2) return;
      const up = awake();
      for (const o of near) {
        const d = away(p, o), n = found(o.key), hint = `${o.key} ${up}`;
        if (n >= HOME || hinted.has(hint) || (up ? n > 0 || d > WATCH_M : d > ASLEEP_M)) continue;
        hinted.add(hint);
        say(up ? 'secret.owl.awake' : 'secret.owl.asleep');
        if (up) getState().playSpatialSound?.('owlCall', [o.x, o.y + EYES.up, o.z], 1, 90);
      }
      if (!up || !leadsWorld()) return;
      for (const who of players()) {
        for (const o of who.id === p.id ? near : owls(who, WATCH_M)) {
          const n = found(o.key), at = n < HOME ? mouse(o) : null;
          if (at && at.sat > CATCH_BREATH_MS && anyPlayerWithin(at.x, at.z, STARTLE_M)) move(o.key, n + 1);
        }
      }
    },
    /** The record moved, here or on the leader. */
    changed() {
      for (const key of Object.keys(record())) {
        const n = found(key), was = told[key] ?? 0;
        if (n === was) continue;
        told[key] = n;
        moved[key] = now();
        const o = near.find((x) => x.key === key), here = !!o && away(me(), o) < HERE_M, s = getState();
        if (o && here && n <= HOME) {
          const at = o.hides[n - 1];
          s.playSpatialSound?.('mouseRun', [at.x, o.y + 0.5, at.z], 1, 40);
          s.playSpatialSound?.('owlCall', [o.x, o.y + EYES.up, o.z], 0.94 + 0.05 * n, 70);
          if (n === 1) say('secret.owl.ran');
          if (n === HOME) { say('secret.owl.home'); s.playSpatialSound?.('gateOpen', [o.burrow.x, o.y, o.burrow.z], 1.5, 40); }
        }
        if (n >= OPEN && was < OPEN && (here || leadsWorld())) pay(n);
      }
    },
    /** Another world was loaded: what it has already given is not given again. */
    reset() {
      known.clear(); hinted.clear(); from = null; near = [];
      told = Object.fromEntries(Object.keys(record()).map((k) => [k, found(k)]));
      moved = {};
    },
  };
}
