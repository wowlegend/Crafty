// players.js — everyone in this world, for code that asks where "the player" is.
//
// A trigger, a target or a spawn that reads one position belongs to one browser. Read these instead: alone they hold the
// player at this browser, with friends they hold them all, whichever browser asks.
import { playerPoint } from '../game/playerPoint.js';
import { useGameStore } from '../store/useGameStore';

/** The id of the player at this browser: 0 for whoever leads the world. */
let selfId = 0;
const self = { id: 0, self: true, x: 0, y: 0, z: 0, alive: true };
const alone = [self];
let friends = [];
let all = alone;

function readSelf() {
  const s = useGameStore.getState();
  const p = playerPoint(s.gameCamera?.position ?? s.playerPosition);
  self.id = selfId;
  self.x = p.x;
  self.y = p.y;
  self.z = p.z;
  self.alive = s.isAlive !== false;
  return self;
}

/** The player at this browser, { id, self: true, x, y, z, alive }, at eye height. Read it, never keep it: it moves. */
export const me = () => readSelf();

/** Every player in this world, this browser's first. Each is { id, self, x, y, z, alive }. Read it, never keep it. */
export function players() {
  readSelf();
  return all;
}

/** The living player nearest (x, z) on the ground plane, and how far, { player, dist }; player null when none lives. */
export function nearestPlayer(x, z) {
  let player = null;
  let dist = Infinity;
  for (const p of players()) {
    if (!p.alive) continue;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < dist) { dist = d; player = p; }
  }
  return { player, dist };
}

/** Whether any living player stands within `r` metres of (x, z). */
export const anyPlayerWithin = (x, z, r) => nearestPlayer(x, z).dist <= r;

/** The session's friends, records it moves in place, and this browser's own id among them. */
export function setFriends(list, id = 0) {
  friends = list;
  selfId = id;
  all = friends.length ? [self, ...friends] : alone;
}
