// kit.js — what every mission's run is made of: its site's frame, its record kept safe, its asks to the world's leader
// (.claude/rules/coop.md), its guardians, its words, sounds and pay. missions/mirror/run.js shows one built from it.
import { toLocal, toWorld } from './sites.js';
import { act as request, inSession, leadsWorld, onAct } from '../net/role.js';
import { me } from '../net/players.js';
import { withPrizes } from '../travel/gear.js';
import { dragonFell, dueIn } from './story.ts';
import { missionRuns, rematches } from './live.js';
import { announce, makeEar } from './calls.ts';
import { makeGuide } from './guide.ts';
import { film, unveil } from './shot.ts';

/** How near its middle a friend must be to move its story. */
const REACH_M = 75;

/**
 * @param {string} id the mission's
 * @param {object} rules
 * @param {Function} rules.sanitize
 * @param {Function} rules.step
 * @param {object} rules.fresh
 * @param {readonly string[]} rules.leads the events only the world's leader raises, from what it sees itself: who is inside,
 *   which guardian fell. A friend's browser that sends one is not heard.
 * @param {((by: { x: number, z: number }, event: string) => boolean) | null} [rules.reaches] whether a friend at `by` can raise
 *   `event`, where being near the middle is not the answer
 * @param {object} deps the game's (missions.js installMissions)
 * @param {(before: object, after: object) => void} onChange hears of every move of the record, on every browser
 */
export function missionKit(id, { sanitize, step, fresh, leads, reaches = null }, { getState, setState, sites, mobs, remove, now }, onChange) {
  let seen = null, seenRaw = null;
  const ear = makeEar(now, mobs), guide = makeGuide(now);
  let crust = false;
  let shown = null; // the record this browser has told its player of
  let answering = false; // the leader is moving the record now

  const site = () => sites()[id] ?? null;
  const record = () => {
    const raw = getState().missions?.[id];
    if (!seen || raw !== seenRaw) { seenRaw = raw; seen = sanitize(raw ?? fresh); }
    return seen;
  };
  const kit = {
    site, record,
    local(x, y, z) { const s = site(); const p = toLocal(s, x, z); return { x: p.x, h: y - s.floor, z: p.z }; },
    /** A direction of the world's in the site's frame. */
    localDir(d) { const p = toLocal({ x: 0, z: 0, turn: site().turn }, d.x, d.z); return { x: p.x, h: d.y, z: p.z }; },
    world(p) { const s = site(); const w = toWorld(s, p.x, p.z); return { x: w.x, y: s.floor + p.h, z: w.z }; },
    near(p, m) { const s = site(); return !!s && Math.hypot(p.x - s.x, p.z - s.z) < m; },
    here: () => getState().missionHere === id,
    /** Whether the story has come to this mission: everything told before it is done (missions/story.ts). */
    due: () => dueIn(id, { ...getState().missions, dragon: { done: dragonFell(getState()) } }, [...Object.keys(missionRuns()), 'dragon']),
    /** Asked each tick: once this mission is `due` and `ms` have passed, its record hears of it, in a quiet moment. */
    hearOfIt(ms = 14000, due = kit.due) {
      if (!record().heard && leadsWorld() && ear.ready(due(), ms)) kit.ask('heard');
    },
    /** Tell the player of it, wherever they are. */
    announce: () => announce(id, setState, now()),
    /** Where the compass points: `site` until the player has seen the place, then nowhere, unless the step `goal` has stood
     *  too long; `where` says where that one is done, local. `m` is how far the place reaches. */
    mark(at, goal, where, m = 45) {
      const p = guide.help(goal, () => { const w = where(goal); return w && kit.world({ h: 0, ...w }); });
      if (!record().seen || !kit.near(me(), m)) return at;
      return p && { x: p.x, z: p.z, key: 'compass.next', hideWithin: 2 };
    },
    /** Where this browser's player stands, in the site's frame, at eye height. */
    me() { const p = me(); return kit.local(p.x, p.y, p.z); },

    /** Ask for the story to move: the leader answers, a friend's press too. */
    ask(event, arg = null) {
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
      seen = null; seenRaw = null; crust = false; ear.reset(); guide.reset();
      kit.sweep(() => true);
      shown = record();
    },

    /** Pay this browser's player, who took part. The leader is paid wherever they are: it is their world's one treasure, and what a
     *  friend wins there without them is won for good. */
    pay({ xp, coins, item }) {
      if (!kit.here() && !answering) return;
      const s = getState();
      if (!kit.here() && inSession()) s.addNotification?.('mission.byFriend', 'quest');
      if (xp) s.grantXP?.(xp, 'Quest');
      if (coins) s.addCoins?.(coins);
      if (item) s.addToInventory?.(item, 1);
      // What it has given is this player's from here on, in a friend's world and in their own.
      const { travelGear = {}, missions } = getState(), more = withPrizes(travelGear, missions, id);
      if (more !== travelGear) setState({ travelGear: more });
    },
    card(name) { if (kit.here()) setState({ missionCard: { id: name, at: now() } }); },
    /** Its boss, called back once the game was won, fell again. */
    beaten() { rematches.beaten(id); },
    /** Film a moment for a player who is here (missions/shot.ts): each cut's places are local. */
    film(cuts) {
      if (!kit.here()) return;
      const w = (p) => p && kit.world(p);
      film(cuts.map((c) => ({ ms: c.ms, title: c.title, from: w(c.from), to: w(c.to), look: w(c.look), lookTo: w(c.lookTo) })));
    },
    /** Film what the chest at `at` held, named by `title`. */
    unveil(at, title, yaw = 0) { if (kit.here()) film(unveil(kit.world, at, title, yaw)); },
    say(key) { if (kit.here()) getState().addNotification?.(key, 'quest'); },
    /** @param {import('../audio/voiceNames.ts').VoiceName} name @param {{ x: number, h: number, z: number }} p */
    sound(name, p, rate = 1, reach = 40) { const w = kit.world(p); getState().playSpatialSound?.(name, [w.x, w.y, w.z], rate, reach); },

    mine: () => mobs().filter((e) => e.mission === id && e.health > 0 && !e.dyingUntil),
    sweep(which) {
      if (!leadsWorld()) return;
      for (const e of [...mobs()]) if (e.mission === id && which(e)) remove(e);
    },
    /** Each frame: the sound of its guardian `e`'s crust coming off, on every friend's screen. */
    hearCrack(e, name) {
      const on = !!e?.crusted;
      if (e && crust && !on) getState().playSpatialSound?.(name, [e.position.x, e.position.y, e.position.z], 1, 40);
      crust = on;
    },
    /** A mission's own creature at `p`, local x and z, and h over the floor. */
    place(type, p, tag) {
      const w = kit.world({ h: 0, ...p });
      return getState().spawnMob?.(w.x, w.z, type, w.y, { source: 'mission', group: id, tag: { mission: id, ...tag } }) ?? null;
    },
  };
  onAct(`missions.${id}`, (args, by) => {
    if (typeof args?.event !== 'string') return;
    if (by.id !== me().id && (leads.includes(args.event) || !site() || !(reaches ? reaches(by, args.event) : kit.near(by, REACH_M)))) return;
    const before = record();
    const after = step(before, args.event, args.arg);
    if (after === before) return;
    answering = true;
    try {
      // Kept as it is read, with all that it proves: whoever asks for a power asks the record itself (travel/gear.js).
      setState({ missions: { ...getState().missions, [id]: sanitize(after) } });
      kit.changed();
    } finally { answering = false; }
  });
  return kit;
}
