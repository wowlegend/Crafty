// kit.ts — what every mission's run is made of: its site's frame, its record kept safe, its asks to the world's leader
// (.claude/rules/coop.md), its guardians, its words, sounds and pay. missions/mirror/run.ts shows one built from it.
import { isPlayersBlow } from '../combat/damageSource.ts';
import type { Mob } from '../ecs/entity.ts';
import type { DamageSource } from '../GameMethods.ts';
import type { GameState } from '../store/gameState.ts';
import type { ItemName } from '../data/items.ts';
import type { VoiceName } from '../audio/voiceNames.ts';
import type { Flat, Point } from '../types/place.ts';
import type { BuiltSite, CardId, CompassMark, Local, MissionDeps, MissionId, Placed, Unread } from './types.ts';
import { toLocal, toWorld } from './sites.ts';
import { act as request, inSession, leadsWorld, onAct, worldHears, type Actor } from '../net/role.ts';
import { me } from '../net/players.js';
import { withPrizes } from '../travel/gear.ts';
import { dueIn, pieceWaits, type Step } from '../game/story.ts';
import { earnHat } from '../game/looks.ts';
import { begun, story } from '../game/road.ts';
import { missionRuns, rematches } from './live.ts';
import { announce, makeEar } from './calls.ts';
import { FIRST_STUCK_MS, makeGuide, STUCK_MS } from './guide.ts';
import { film, unveil, type Cut } from './shot.ts';
import type { Line } from '../i18n/i18n.ts';

/** How near its middle a friend must be to move its story. */
const REACH_M = 75;
/** The longest the next place is held back for a player who does not go home, ms. */
const LONG_MS = 90000;
/** A place with a voice of its own calls from this near its middle, metres, until its own music takes over; how far off the call is still whole; and
 *  how long it is silent after one, ms: seldom, and never on a beat. */
const CALLS_M = 200, CALL_WHOLE_M = 80, SILENT_MS = [20000, 36000] as const;

const built = (step: Step) => step === 'dragon' || step in missionRuns();

/** A mission's rules, pure (missions/<id>/rules.ts). An event it has not heard of leaves the record as it is. */
interface Rules<Story, Event extends string> {
  sanitize(raw: Unread<Story>): Story;
  step(record: Story, event: Event, arg?: unknown): Story;
  fresh: Story;
  /** The events only the world's leader raises, from what it sees itself: who is inside, which guardian fell. A friend's
   *  browser that sends one is not heard. */
  leads: readonly Event[];
  /** Whether a friend at `by` can raise `event`, where being near the middle is not the answer. */
  reaches?(by: Actor, event: Event): boolean;
}
/** What it reads of the store and asks of it. */
type Game = Partial<Pick<GameState, 'missions' | 'missionHere' | 'missionCard' | 'spineCard' | 'questSpine' | 'travelGear' | 'bossTier' | 'bossDefeated' | 'grantXP' | 'addCoins' | 'addToInventory' | 'addNotification' | 'playSpatialSound' | 'spawnMob'>>;
/** A film's cut (missions/shot.ts) with its places in the site's frame. */
type LocalCut = { [K in keyof Cut]: K extends 'ms' | 'title' ? Cut[K] : Local };
export interface Reward { xp?: number; coins?: number; item?: ItemName }

/** @param onChange hears of every move of the record, on every browser */
export function missionKit<Story extends object, Site extends Placed, Event extends string>(
  id: MissionId, { sanitize, step, fresh, leads, reaches }: Rules<Story, Event>, { getState, setState, sites, mobs, remove, now }: MissionDeps<Game>,
  onChange: (before: Story, after: Story) => void,
) {
  let seen: Story | null = null, seenRaw: unknown = null;
  const ear = makeEar(now, mobs), guide = makeGuide(now, id === 'bell' ? FIRST_STUCK_MS : STUCK_MS);
  let unseen: number | null = null; // since when a piece of the ring has waited to be seen rising
  let crust = false;
  let shown: Story | null = null; // the record this browser has told its player of
  let answering = false; // the leader is moving the record now
  let callAt = 0;

  const site = () => (sites()[id] ?? null) as Site | null;
  /** Where it stands, for what is only asked where it does. */
  const here = () => site() as unknown as BuiltSite;
  const record = (): Story => {
    const raw = getState().missions?.[id];
    if (!seen || raw !== seenRaw) { seenRaw = raw; seen = sanitize((raw ?? fresh) as Unread<Story>); }
    return seen;
  };
  /** The part of every mission's record that says how far the player is with it. */
  const told = () => record() as { heard?: boolean; seen?: boolean; done?: boolean };
  const kit = {
    site, record,
    local(x: number, y: number, z: number): Local { const s = here(); const p = toLocal(s, x, z); return { x: p.x, h: y - s.floor, z: p.z }; },
    /** A direction of the world's in the site's frame. */
    localDir(d: Point): Local { const p = toLocal({ x: 0, z: 0, turn: here().turn }, d.x, d.z); return { x: p.x, h: d.y, z: p.z }; },
    world(p: Local): Point { const s = here(); const w = toWorld(s, p.x, p.z); return { x: w.x, y: s.floor + p.h, z: w.z }; },
    near(p: Flat, m: number) { const s = site(); return !!s && Math.hypot(p.x - s.x, p.z - s.z) < m; },
    here: () => getState().missionHere === id,
    /** Whether the story has come to this mission: everything told before it is done (game/story.ts). */
    due: () => dueIn(id, getState(), built),
    /** Asked each tick: once this mission is `due` and `ms` have passed, its record hears of it, in a quiet moment. The first night
     *  comes before them all, and the piece just won is seen rising first, or left waiting LONG_MS. */
    hearOfIt(ms = 7000, due?: () => boolean): void {
      const s = getState();
      if (told().heard || !leadsWorld() || story.vigil || !begun(s) || s.missionCard || s.spineCard) return; // one thing told at a time
      if (!pieceWaits(getState().missions)) unseen = null; else if (kit.due() && now() - (unseen ??= now()) < LONG_MS) return;
      if (ear.ready((due ?? kit.due)(), ms)) kit.ask('heard' as Event);
    },
    /** Tell the player of it, wherever they are. */
    announce(): void { announce(id, setState, now()); },
    /** Where the compass points: `site` until the player has seen the place, then nowhere, unless the step `goal` has stood
     *  too long; `where` says where that one is done, local. `m` is how far the place reaches. */
    mark(at: CompassMark, goal: Line | null, where: (goal: Line) => Flat & { h?: number } | null, m = 45): CompassMark | null {
      const p = guide.help(goal, () => { const w = goal && where(goal); return w ? kit.world({ h: 0, ...w }) : null; });
      if (!told().seen || !kit.near(me(), m)) return at;
      return p && { x: p.x, z: p.z, key: 'compass.next', hideWithin: 2 };
    },
    /** Where this browser's player stands, in the site's frame, at eye height. */
    me(): Local { const p = me(); return kit.local(p.x, p.y, p.z); },

    /** Ask for the story to move: the leader answers, a friend's press too. False when it does not move for it. */
    ask(event: Event, arg: unknown = null): boolean {
      if (step(record(), event, arg) === record()) return false;
      return request(`missions.${id}`, { event, arg });
    },
    /** The record moved, here or on the leader. */
    changed() {
      const after = record();
      const before = shown ?? after;
      shown = after;
      if (before !== after) onChange(before, after);
    },
    reset() {
      seen = null; seenRaw = null; crust = false; unseen = null; callAt = 0; ear.reset(); guide.reset();
      kit.sweep(() => true);
      shown = record();
    },

    /** Pay this browser's player, who took part. The leader is paid wherever they are: it is their world's one treasure, and what a
     *  friend wins there without them is won for good. */
    pay({ xp, coins, item }: Reward) {
      if (!kit.here() && !answering) return;
      const s = getState();
      if (!kit.here() && inSession()) s.addNotification?.('mission.byFriend', 'quest');
      if (xp) s.grantXP?.(xp, 'Quest');
      if (coins) s.addCoins?.(coins);
      if (item) s.addToInventory?.(item, 1);
      // What it has given is this player's from here on, in a friend's world and in their own.
      const { travelGear = {}, missions } = getState(), more = withPrizes(travelGear, missions, id);
      if (more !== travelGear) setState({ travelGear: more });
      const hat = told().done ? earnHat(id) : null;
      if (hat) s.addNotification?.(`hat.won.${hat}` as Line, 'quest');
    },
    card(name: CardId) { if (kit.here()) setState({ missionCard: { id: name, at: now() } }); },
    /** Its boss, called back once the game was won, fell again. */
    beaten() { rematches.beaten(id); },
    /** Its boss on its feet, or null. */
    boss(): Mob | null { for (const e of mobs()) if (e.mission === id && (e.keeper || e.warden) && e.health > 0 && !e.dyingUntil) return e; return null; },
    /** A creature fell: if it was its boss, the story hears of it by `event`. */
    fell(e: Mob | undefined, event: Event) {
      if (e?.mission !== id || !(e.keeper || e.warden)) return;
      if (e.again) kit.beaten(); else kit.ask(event);
    },
    /** A blow of this player's that its guardian's crust turned: told once in `restMs`. False when it was none. */
    clang(e: Mob, source: DamageSource | undefined, restMs: number, name: VoiceName, line: Line, rate = 1): boolean {
      const t = now();
      if (e.mission !== id || (source !== undefined && !isPlayersBlow(source)) || t - (e.clangAt || 0) < restMs) return false;
      e.clangAt = t;
      getState().playSpatialSound?.(name, [e.position.x, e.position.y, e.position.z], rate, 24);
      kit.say(line);
      return true;
    },
    /** Film a moment for a player who is here (missions/shot.ts): each cut's places are local. */
    film(cuts: LocalCut[]) {
      if (!kit.here()) return;
      const w = (p: Local | undefined) => p && kit.world(p);
      film(cuts.map((c) => ({ ms: c.ms, title: c.title, from: kit.world(c.from), to: w(c.to), look: kit.world(c.look), lookTo: w(c.lookTo) })));
    },
    /** Film what the chest at `at` held, named by `title`. */
    unveil(at: Local, title: Line, yaw = 0) { if (kit.here()) film(unveil(kit.world, at, title, yaw)); },
    say(key: Line) { if (kit.here()) getState().addNotification?.(key, 'quest'); },
    sound(name: VoiceName, p: Local, rate = 1, reach = 40) { const w = kit.world(p); getState().playSpatialSound?.(name, [w.x, w.y, w.z], rate, reach); },
    /** Each tick: its place calls from `p`, for whoever is near and at no mission yet, until its story is over. */
    calls(name: VoiceName, p: Local, rate: number) {
      if (now() < callAt || getState().missionHere || told().done || !kit.near(me(), CALLS_M) || story.vigil || !worldHears('missions')) return;
      callAt = now() + SILENT_MS[0] + (SILENT_MS[1] - SILENT_MS[0]) * Math.random();
      kit.sound(name, p, rate, CALL_WHOLE_M);
    },

    mine: () => mobs().filter((e) => e.mission === id && e.health > 0 && !e.dyingUntil),
    sweep(which: (mob: Mob) => boolean) {
      if (!leadsWorld()) return;
      for (const e of [...mobs()]) if (e.mission === id && which(e)) remove(e);
    },
    /** Each frame: the sound of its guardian `e`'s crust coming off, on every friend's screen. */
    hearCrack(e: Mob | null | undefined, name: VoiceName) {
      const on = !!e?.crusted;
      if (e && crust && !on) getState().playSpatialSound?.(name, [e.position.x, e.position.y, e.position.z], 1, 40);
      crust = on;
    },
    /** A mission's own creature at `p`, local x and z, and h over the floor. */
    place(type: string, p: Flat & { h?: number }, tag: Partial<Mob>): number | null {
      const w = kit.world({ h: 0, ...p });
      return getState().spawnMob?.(w.x, w.z, type, w.y, { source: 'mission', group: id, tag: { mission: id, ...tag } }) ?? null;
    },
  };
  onAct(`missions.${id}`, (args, by) => {
    if (typeof args?.event !== 'string') return;
    const event = args.event as Event;
    if (by.id !== me().id && (leads.includes(event) || !site() || !(reaches ? reaches(by, event) : kit.near(by, REACH_M)))) return;
    const before = record();
    const after = step(before, event, args.arg);
    if (after === before) return;
    answering = true;
    try {
      // Kept as it is read, with all that it proves: whoever asks for a power asks the record itself (travel/gear.ts). What a newer game wrote in it
      // rides along (game/newerSave.ts).
      const { missions } = getState();
      setState({ missions: { ...missions, [id]: { ...missions?.[id], ...sanitize(after as Unread<Story>) } } });
      kit.changed();
    } finally { answering = false; }
  });
  return kit;
}
