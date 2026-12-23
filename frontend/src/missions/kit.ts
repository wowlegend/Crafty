// kit.ts — what every mission's run is made of: its site's frame, its record kept safe, its asks to the world's leader
// (.claude/rules/coop.md), its guardians, its words, sounds and pay. missions/mirror/run.ts shows one built from it.
import type { Mob } from '../ecs/entity.ts';
import type { GameState } from '../store/gameState.ts';
import type { ItemName } from '../data/items.ts';
import type { VoiceName } from '../audio/voiceNames.ts';
import type { Flat, Point } from '../types/place.ts';
import type { BuiltSite, CardId, CompassMark, Local, MissionDeps, MissionId, Placed, Unread } from './types.ts';
import { toLocal, toWorld } from './sites.ts';
import { act as request, leadsWorld, onAct } from '../net/role.js';
import { me } from '../net/players.js';
import { dragonFell, dueIn } from './story.ts';
import { missionRuns, rematches } from './live.ts';
import { announce, makeEar } from './calls.ts';
import { makeGuide } from './guide.ts';
import { film, unveil, type Cut } from './shotFrames.ts';
import type { Line } from '../i18n/i18n.ts';

/** A mission's rules, pure (missions/<id>/rules.ts). An event it has not heard of leaves the record as it is. */
interface Rules<Story, Event extends string> {
  sanitize(raw: Unread<Story>): Story;
  step(record: Story, event: Event, arg?: unknown): Story;
  fresh: Story;
}
/** What it reads of the store and asks of it. */
type Game = Partial<Pick<GameState, 'missions' | 'missionHere' | 'bossTier' | 'bossDefeated' | 'gameWon' | 'grantXP' | 'addCoins' | 'addToInventory' | 'addNotification' | 'playSpatialSound' | 'spawnMob'>>;
/** A film's cut (missions/shotFrames.ts) with its places in the site's frame. */
export type LocalCut = { [K in keyof Cut]: K extends 'ms' | 'title' ? Cut[K] : Local };
export interface Reward { xp?: number; coins?: number; item?: ItemName }

/** @param onChange hears of every move of the record, on every browser */
export function missionKit<Story extends object, Site extends Placed, Event extends string>(
  id: MissionId, { sanitize, step, fresh }: Rules<Story, Event>, { getState, setState, sites, mobs, remove, now }: MissionDeps<Game>,
  onChange: (before: Story, after: Story) => void,
) {
  let seen: Story | null = null, seenRaw: unknown = null;
  const ear = makeEar(now, mobs), guide = makeGuide(now);
  let shown: Story | null = null; // the record this browser has told its player of

  const site = () => (sites()[id] ?? null) as Site | null;
  /** Where it stands, for what is only asked where it does. */
  const here = () => site() as unknown as BuiltSite;
  const record = (): Story => {
    const raw = getState().missions?.[id];
    if (!seen || raw !== seenRaw) { seenRaw = raw; seen = sanitize((raw ?? fresh) as Unread<Story>); }
    return seen;
  };
  /** The part of every mission's record that says how far the player is with it. */
  const told = () => record() as { heard?: boolean; seen?: boolean };
  const kit = {
    site, record,
    local(x: number, y: number, z: number): Local { const s = here(); const p = toLocal(s, x, z); return { x: p.x, h: y - s.floor, z: p.z }; },
    /** A direction of the world's in the site's frame. */
    localDir(d: Point): Local { const p = toLocal({ x: 0, z: 0, turn: here().turn }, d.x, d.z); return { x: p.x, h: d.y, z: p.z }; },
    world(p: Local): Point { const s = here(); const w = toWorld(s, p.x, p.z); return { x: w.x, y: s.floor + p.h, z: w.z }; },
    near(p: Flat, m: number) { const s = site(); return !!s && Math.hypot(p.x - s.x, p.z - s.z) < m; },
    here: () => getState().missionHere === id,
    /** Whether the story has come to this mission: everything told before it is done (missions/story.ts). */
    due: () => dueIn(id, { ...getState().missions, dragon: { done: dragonFell(getState()) } }, [...Object.keys(missionRuns()), 'dragon']),
    /** Asked each tick: once this mission is `due` and `ms` have passed, its record hears of it, in a quiet moment. */
    hearOfIt(ms = 14000, due?: () => boolean): void {
      if (!told().heard && leadsWorld() && ear.ready((due ?? kit.due)(), ms)) kit.ask('heard' as Event);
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
      seen = null; seenRaw = null; ear.reset(); guide.reset();
      kit.sweep(() => true);
      shown = record();
    },

    pay({ xp, coins, item }: Reward) {
      if (!kit.here()) return;
      const s = getState();
      if (xp) s.grantXP?.(xp, 'Quest');
      if (coins) s.addCoins?.(coins);
      if (item) s.addToInventory?.(item, 1);
    },
    card(name: CardId) { if (kit.here()) setState({ missionCard: { id: name, at: now() } }); },
    /** Its boss, called back once the game was won, fell again. */
    beaten() { rematches.beaten(id); },
    /** Film a moment for a player who is here (missions/shotFrames.ts): each cut's places are local. */
    film(cuts: LocalCut[]) {
      if (!kit.here()) return;
      const w = (p: Local | undefined) => p && kit.world(p);
      film(cuts.map((c) => ({ ms: c.ms, title: c.title, from: kit.world(c.from), to: w(c.to), look: kit.world(c.look), lookTo: w(c.lookTo) })));
    },
    /** Film what the chest at `at` held, named by `title`. */
    unveil(at: Local, title: Line, yaw = 0) { if (kit.here()) film(unveil(kit.world, at, title, yaw)); },
    say(key: Line) { if (kit.here()) getState().addNotification?.(key, 'quest'); },
    sound(name: VoiceName, p: Local, rate = 1, reach = 40) { const w = kit.world(p); getState().playSpatialSound?.(name, [w.x, w.y, w.z], rate, reach); },

    mine: () => mobs().filter((e) => e.mission === id && e.health > 0 && !e.dyingUntil),
    sweep(which: (mob: Mob) => boolean) {
      if (!leadsWorld()) return;
      for (const e of [...mobs()]) if (e.mission === id && which(e)) remove(e);
    },
    /** A mission's own creature at `p`, local x and z, and h over the floor. */
    place(type: string, p: Flat & { h?: number }, tag: Partial<Mob>): number | null {
      const w = kit.world({ h: 0, ...p });
      return getState().spawnMob?.(w.x, w.z, type, w.y, { source: 'mission', group: id, tag: { mission: id, ...tag } }) ?? null;
    },
  };
  onAct(`missions.${id}`, (args) => {
    if (typeof args?.event !== 'string') return;
    const before = record();
    const after = step(before, args.event as Event, args.arg);
    if (after === before) return;
    setState({ missions: { ...getState().missions, [id]: after } });
    kit.changed();
  });
  return kit;
}
