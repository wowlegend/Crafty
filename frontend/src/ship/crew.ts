// crew.ts — the ship among friends: who has her wheel, and how her way through the water gets from the browser that sails
// her to the others.
//
// WHOEVER STEERS SAILS HER. The helmsman's own browser moves her and tells the rest where she is, by way of the leader. Sent
// to the leader and back, a turn of the wheel would be felt a tenth of a second late or more, and she is a thing of small
// corrections; seen from the deck, that tenth is nothing. The leader still decides who has the wheel, takes her back the
// moment that player lets go, falls, or is not heard from, and keeps where she lies. Alone, all of this is one comparison.
//
// WHOEVER STANDS AT THE GUN FIRES IT. Two at sea had one who steered and one who had nothing to do (playtest, 1 Jan 2027). Who that is, every
// browser sees for itself by who stands there; where the gun looks and what it fired goes round as a second vessel, with the gunner its pilot.
import { useGameStore } from '../store/useGameStore';
import { act, inSession, isNumber, leadsWorld, onAct, type Actor } from '../net/role.ts';
import { me, players } from '../net/players.ts';
import { shareVessel, type VesselPose } from '../net/vessels.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { SAIL, SKY, type Hull, type Way } from './sail.ts';

export const NOBODY = -1;
/** A pose older than this says nothing of where she is, seconds: she lies to until the next. */
const LOST_S = 2.5;
/** A friend at the wheel who has said nothing for this long has lost it, ms. */
const SILENT_MS = 4000;
/** Faster than she sails on a gust, m/s, and how far off her place may be besides, in all: a friend's page may say anything, and she
 *  is nowhere she cannot have come to since she was last heard of. */
const FASTEST_MPS = 50, SLACK_M = 40;
/** Faster than she ever turns, radians a second. */
const FASTEST_TURN = 2;
/** From this far off a friend may ask for the wheel, m: what the leader has of them is a little old. */
const REACH_M = 40;

export const helm = () => useGameStore.getState().helm;
export const setHelm = (id: number) => { if (helm() !== id) useGameStore.setState({ helm: id }); };
/** Whose browser sails her: whoever has the wheel, and the leader's while nobody does. */
export const pilot = () => Math.max(0, helm());
export const sailsHere = () => pilot() === me().id;

/** What each of her moments has come to: they only grow, so a lost packet loses none of them. */
export const count = { leaps: 0, bumps: 0, shots: 0 };
export const lastShot = { x: 0, y: 0, z: 0 };

/** What the gun has fired by the hand of whoever stands at it, and where the last of it was meant for. */
export const guns = { shots: 0, x: 0, y: 0, z: 0 };
/** The same as the gunner tells it, and when that came. */
export const gunTold = { at: -Infinity, yaw: 0, pitch: 0, shots: 0, x: 0, y: 0, z: 0 };

const WAY = ['x', 'z', 'yaw', 'vx', 'vz', 'spin', 'rudder', 'gust', 'set', 'sky', 'y', 'vy'] as const satisfies readonly (keyof Way)[];
/** In the water every page has her height from its own sea. Told with the swell in it, she would never have come to rest, and go out at the full rate for ever. (`air` is a page's own, and one out of sight has only heard of her `sky`.) */
const AFLOAT: Partial<Way> = { y: SEA_LEVEL, vy: 0 };
const COUNTS = ['leaps', 'bumps', 'shots'] as const;
const LONG = WAY.length + 5 + COUNTS.length;
/** Where whoever sails her has her, for a browser that does not; `fresh` until ship.ts has taken it up. */
export const told = {
  fresh: false,
  way: { x: 0, z: 0, yaw: 0, vx: 0, vz: 0, spin: 0, rudder: 0, gust: 0, set: 0, sky: 0, y: 0, vy: 0 } as Way,
  gunYaw: 0, gunPitch: 0, shot: { x: 0, y: 0, z: 0 }, leaps: 0, bumps: 0, shots: 0,
};

// How long the one at the wheel has said nothing, in this page's own steps: a page that stops for some seconds has not
// listened, and they have not been silent.
let quiet = 0, mindedAt = 0, heldBy = NOBODY;
const STEP_MS = 1000;
/** The leader's page is out of sight: it hears of her once a second, and cannot sail her. */
export const leaderAway = () => !leadsWorld() && players().some((p) => p.id === 0 && !!p.away);
/** The leader's eye on whoever has her wheel, so nobody who is gone can keep it. */
export function mindTheWheel() {
  const by = helm(), now = performance.now();
  quiet = by === heldBy ? quiet + Math.min(STEP_MS, now - mindedAt) : 0;
  heldBy = by;
  mindedAt = now;
  if (by <= 0 || !leadsWorld()) return;
  const who = players().find((p) => p.id === by && !p.self);
  if (!who || !who.alive || who.away || quiet > SILENT_MS) setHelm(NOBODY);
}

interface Gun { yaw: number; pitch: number }
/** Between two words of where she lies, which every friend is sent, ms. */
export const SAVE_MS = 1000;
const STILL = { vx: 0, vz: 0, spin: 0, gust: 0, set: 0 };
const within = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const isTriple = (v: unknown): v is number[] => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n) && Math.abs(n) < 1e6);

/** A shot's place goes in whole decimetres: whole numbers step (net/poseTrack.ts), where metres would be drawn between two shots,
 *  and two shots far apart would be taken for a ship that was put somewhere else. */
const DM = 10;

/** This page is out of sight and draws no frame, so nothing of ship.ts runs: what the leader owes its friends of her is done here. */
const unseen = () => inSession() && leadsWorld() && document.visibilityState === 'hidden';

interface Yard {
  hull: Hull; gun: Gun;
  /** Puts a friend's shot in the air as a true one, which hurts and breaks: the leader's alone. */
  fly(at: number[], v: number[], left: number): void;
  /** `dt` seconds of the shots in the air. */
  flies(dt: number): void;
  /** Who stands at the gun and has it in hand, or NOBODY; and whether `by` may fire it for standing there. */
  gunner(): number;
  atGun(by: Actor): boolean;
  call(by: Actor, sky: boolean): void;
  /** Writes down where she lies, if that is news. */
  keep(): void;
}
/** Join her to the session. */
export function shareShip({ hull, gun, fly, flies, gunner, atGun, call, keep }: Yard) {
  let shotAt = -Infinity, tendedAt = 0, heardAt = 0, slack = SLACK_M;
  let keptAt = 0, owed = false;
  const heard = { x: 0, z: 0 };
  shareVessel('sloop', {
    read: (): VesselPose => [...WAY.map((k) => (hull.air || hull.sky ? hull[k] : AFLOAT[k] ?? hull[k])), gun.yaw, gun.pitch, ...[lastShot.x, lastShot.y, lastShot.z].map((v) => Math.round(v * DM)), ...COUNTS.map((k) => count[k] % 65536)],
    put(pose, age) {
      if (!pose || pose.length !== LONG) return;
      if (age > LOST_S) return;
      const now = performance.now();
      if (leadsWorld()) {
        const left = slack + (FASTEST_MPS * (now - heardAt)) / 1000 - Math.hypot(pose[0] - heard.x, pose[1] - heard.z);
        if (left < 0) return;
        slack = Math.min(SLACK_M, left);
      }
      heardAt = now;
      heard.x = pose[0]; heard.z = pose[1];
      quiet = 0;
      const { way } = told;
      WAY.forEach((k, i) => { way[k] = pose[i]; });
      // Let go of, she sails on with what was said last, and whoever stands on her with her.
      const slower = Math.min(1, FASTEST_MPS / Math.max(1, Math.hypot(way.vx, way.vz)));
      way.vx *= slower; way.vz *= slower;
      way.spin = within(way.spin, -FASTEST_TURN, FASTEST_TURN);
      way.rudder = within(way.rudder, -1, 1);
      way.gust = within(way.gust, 0, SAIL.gustS);
      way.set = within(way.set, 0, 1);
      way.sky = way.sky > 0.5 ? 1 : 0;
      way.y = within(way.y, 0, SKY.roof + 5); way.vy = within(way.vy, -20, 20);
      if (unseen()) Object.assign(hull, way);
      const [yaw, pitch, x, y, z, ...counts] = pose.slice(WAY.length);
      told.gunYaw = yaw; told.gunPitch = pitch;
      Object.assign(told.shot, { x: x / DM, y: y / DM, z: z / DM });
      COUNTS.forEach((k, i) => { told[k] = counts[i]; });
      told.fresh = true;
    },
    pilot,
    tend() {
      mindTheWheel();
      const now = performance.now(), dt = Math.min(1.5, (now - tendedAt) / 1000);
      tendedAt = now;
      if (helm() <= 0) { heardAt = now; slack = SLACK_M; heard.x = hull.x; heard.z = hull.z; }
      if (!unseen()) return;
      // The leader looked away with the wheel in hand: she stops, and a friend may take it.
      if (helm() === 0) { setHelm(NOBODY); Object.assign(hull, STILL); }
      if (helm() !== NOBODY) owed = true;
      if (owed && now - keptAt >= SAVE_MS) { keptAt = now; owed = false; keep(); }
      flies(dt);
    },
  });
  shareVessel('sloop gun', {
    read: (): VesselPose => (gunner() === me().id ? [gun.yaw, gun.pitch, ...[guns.x, guns.y, guns.z].map((v) => Math.round(v * DM)), guns.shots % 65536, Math.floor(performance.now() / 700) % 65536] : null), // the last only says that they are still at it
    put(pose, age) {
      if (!pose || pose.length !== 7 || age > LOST_S) return;
      const [yaw, pitch, x, y, z, shots] = pose;
      Object.assign(gunTold, { at: performance.now(), yaw, pitch, x: x / DM, y: y / DM, z: z / DM, shots });
    },
    pilot: () => Math.max(0, gunner()),
  });
  onAct('ship.helm', (args, by) => {
    if (args?.take !== true) { if (helm() === by.id) setHelm(NOBODY); return; }
    if (helm() === NOBODY && Math.hypot(by.x - hull.x, by.z - hull.z) < REACH_M) setHelm(by.id);
  });
  onAct('ship.fire', (args, by) => {
    const { at, v, left } = args ?? {}, now = performance.now();
    if ((helm() !== by.id && !atGun(by)) || !isTriple(at) || !isTriple(v) || !isNumber(left) || now - shotAt < 450) return;
    if (Math.hypot(at[0] - hull.x, at[2] - hull.z) > REACH_M || Math.hypot(...v) > 140) return;
    shotAt = now;
    fly(at, v, Math.min(5, Math.max(0, left)));
  });
  onAct('ship.call', (args, by) => call(by, args?.sky === true));
}
export const askWheel = (take: boolean) => act('ship.helm', { take });
