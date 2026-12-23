// kit.js — what every mission's run is made of: its site's frame, its record kept safe, its asks to the world's leader
// (.claude/rules/coop.md), its guardians, its words, sounds and pay. missions/mirror/run.js shows one built from it.
import { toLocal, toWorld } from './sites.js';
import { act as request, leadsWorld, onAct } from '../net/role.js';
import { me } from '../net/players.js';
import { dragonFell, dueIn } from './story.ts';
import { missionRuns, rematches } from './live.js';

/**
 * @param {string} id the mission's
 * @param {{ sanitize: Function, step: Function, fresh: object }} rules
 * @param {object} deps the game's (missions.js installMissions)
 * @param {(before: object, after: object) => void} onChange hears of every move of the record, on every browser
 */
export function missionKit(id, { sanitize, step, fresh }, { getState, setState, sites, mobs, remove, now }, onChange) {
  let seen = null, seenRaw = null;
  let quietFrom = null;
  let shown = null; // the record this browser has told its player of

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
    /** Asked each tick: once this mission is due and `ms` have passed, its record hears of it. */
    hearOfIt(ms = 25000) {
      if (record().heard || !leadsWorld() || !kit.due()) return;
      quietFrom ??= now();
      if (now() - quietFrom > ms) kit.ask('heard');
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
      seen = null; seenRaw = null; quietFrom = null;
      kit.sweep(() => true);
      shown = record();
    },

    pay({ xp, coins, item }) {
      if (!kit.here()) return;
      const s = getState();
      if (xp) s.grantXP?.(xp, 'Quest');
      if (coins) s.addCoins?.(coins);
      if (item) s.addToInventory?.(item, 1);
    },
    card(name) { if (kit.here()) setState({ missionCard: { id: name, at: now() } }); },
    /** Its boss, called back once the game was won, fell again. */
    beaten() { rematches.beaten(id); },
    say(key) { if (kit.here()) getState().addNotification?.(key, 'quest'); },
    /** @param {import('../audio/voiceNames.ts').VoiceName} name @param {{ x: number, h: number, z: number }} p */
    sound(name, p, rate = 1, reach = 40) { const w = kit.world(p); getState().playSpatialSound?.(name, [w.x, w.y, w.z], rate, reach); },

    mine: () => mobs().filter((e) => e.mission === id && e.health > 0 && !e.dyingUntil),
    sweep(which) {
      if (!leadsWorld()) return;
      for (const e of [...mobs()]) if (e.mission === id && which(e)) remove(e);
    },
    /** A mission's own creature at `p`, local x and z, and h over the floor. */
    place(type, p, tag) {
      const w = kit.world({ h: 0, ...p });
      return getState().spawnMob?.(w.x, w.z, type, w.y, { source: 'mission', group: id, tag: { mission: id, ...tag } }) ?? null;
    },
  };
  onAct(`missions.${id}`, (args) => {
    if (typeof args?.event !== 'string') return;
    const before = record();
    const after = step(before, args.event, args.arg);
    if (after === before) return;
    setState({ missions: { ...getState().missions, [id]: after } });
    kit.changed();
  });
  return kit;
}
