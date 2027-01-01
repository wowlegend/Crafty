// raid.ts: a captain comes into the bay. Whoever has sailed for a little while by day meets one: a sail on the horizon, her name, and a fight of ship against ship (foeShip.ts). Sunk, she
// leaves her sails to the ship that sank her, and the next one is another (captains.ts). Nobody has to fight: whoever sails off, goes ashore or up into the air is let go, and she
// comes again another time as she was. How many were sunk and whose sails are up is the world's, in the missions' records' `captains`; the leader keeps it, and sails her.
import { GameMethods } from '../../GameMethods.ts';
import { CRATE } from '../../game/crates.ts';
import { worldNow } from '../../game/worldClock.ts';
import { t as said, type Line } from '../../i18n/i18n.ts';
import { whileAway } from '../../net/heartbeat.ts';
import { me, players } from '../../net/players.ts';
import { act, leadsWorld, onAct } from '../../net/role.ts';
import { seaHere } from '../../sea/seaHere.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { surfaceBlockAt } from '../../world/climate.ts';
import { SEA_LEVEL } from '../../world/oceanProfile.ts';
import { onWave } from '../../world/standingWaveHere.ts';
import { NOBODY, helm } from '../crew.ts';
import { gun, onBlast, setTargets, type Target } from '../gun.ts';
import { CAPTAINS, FIRST_SUIT, atStern, charging, foeOf, horizon, hunt, hurtOf, purseOf, readRaids, rush, wholeOf } from './captains.ts';
import { makeFoeShip } from './foeShip.ts';

/** How long one sails before the first of them comes, and before every other, seconds under way; and how fast under way is. */
const FIRST_S = 15, NEXT_S = 150, AGAIN_S = 120, UNDER_WAY_MPS = 3;
/** She lets go of whoever is this far from her, or off the water, for so long. */
const LOST_M = 260, LOST_S = 14, SKY_S = 5;
/** From how far a player has a part in it. */
const PART_M = 260;
/** What burns on the water burns so long, hurts from so near, and so often. */
const BURNS_MS = 6500, BURNS_M = 5.5, SINGES_MS = 900;
/** Nobody comes where the sea has a story of its own going on: the Soggy Duchess's reef and the Sleeper, metres about them. */
const STORY_M = { reef: 430, sleeper: 260 } as const;

const state = useGameStore.getState, record = () => readRaids(state().missions?.captains);
/** How deep the water is there, metres: none over the wave that stands frozen. */
export const deep = (x: number, z: number) => (onWave(x, z) ? -1 : SEA_LEVEL - (surfaceBlockAt(x, z).groundY as number));
const who = () => said(foeOf(n).who.name);

let n = 0, taken = 0, t = 0, comes = false, on = false, sailed = 0, lost = 0, tries = 0, singedAt = 0, blownAt = 0, died = false;
let start: { x: number; z: number; yaw: number } | null = null;
const place = { x: 0, z: 0 };
/** Where the water burns, and until when. */
export const burns: { x: number; z: number; till: number }[] = [];
const trick = (k: string) => { const { trick: has } = foeOf(n).who; return has === k || (has === 'all' && k !== 'plates' && k !== 'tar'); };
const health = (share: number) => Math.max(1, Math.round((state().maxHealth ?? 100) * share));

export const foe = makeFoeShip({
  getState: state, now: worldNow, ship: () => GameMethods.ship, reef: () => (on || !leadsWorld() ? place : null),
  blows: () => taken, blow: () => { act('captains.blow'); },
  ways: {
    vessel: 'captain',
    called: who,
    whole: () => wholeOf(n), shots: () => foeOf(n).who.shots + (foeOf(n).round > 1 ? 1 : 0), rest: () => foeOf(n).who.rest * (1 - 0.07 * foeOf(n).round), damage: () => health(hurtOf(n)),
    voices: { howl: 'shipHorn', hurt: 'shipBump', sink: 'shipSinks' }, reels: 1.5,
    from: () => start,
    course: (h, prey) => (prey ? (comes ? rush : hunt)(h, prey, deep) : null),
    again: () => (trick('twice') ? 2.2 : 0),
    rams: () => (comes ? health(1.7 * hurtOf(n)) : 0),
    open: (p) => foeOf(n).who.trick !== 'plates' || atStern(foe.hull, p),
    more: {
      read: () => [n, taken, comes ? 1 : 0],
      put([which = 0, blows = 0, rushes = 0]) {
        if (!on || which !== n) { n = Math.max(0, Math.round(which)); taken = blows; on = true; burns.length = 0; arrives(); }
        if (blows > taken) { taken = blows; foe.struck(false); }
        if (rushes === 1 && !comes) warns();
        comes = rushes === 1;
      },
    },
  },
});

const near = () => { const p = me(); return Math.hypot(p.x - foe.hull.x, p.z - foe.hull.z) < PART_M; };
const say = (key: Line) => { if (near()) state().addNotification?.(key, 'quest', { vars: { who: who() }, each: true }); };
function arrives() {
  foe.reset();
  died = false;
  if (!near()) return;
  const { who: { name, text }, round } = foeOf(n);
  useGameStore.setState({ missionCard: { id: name, at: worldNow(), title: name, over: round ? 'raid.again' : 'raid.sail', text } });
}
/** She is about to ram: her horn. */
const warns = () => { if (near()) state().playSpatialSound?.('shipHorn', [foe.hull.x, foe.hull.y + 2, foe.hull.z], 0.72, 220); };

/** She goes her way. `why` is what she calls after them. */
function leaves(why: 'raid.off' | 'raid.unfair' | null) {
  if (why) say(why);
  foe.leaves();
  on = comes = false; sailed = -AGAIN_S; lost = 0;
}

/** Whether one may come now, where the ship is: by day, over open water, with nobody else to fight. */
function mayCome() {
  const s = state(), ship = GameMethods.ship?.hull();
  if (!ship || helm() === NOBODY || ship.sky > 0 || s.isDay === false || s.dawnRush || s.bossActive || s.giantFight || s.vigil || s.riftPowers || s.missionShot) return false;
  const sea = seaHere(), far = (id: string) => { const i = sea.islands.find((q: { id: string }) => q.id === id) as { x: number; z: number } | undefined; return i ? Math.hypot(i.x - ship.x, i.z - ship.z) : Infinity; };
  return far('reef') > STORY_M.reef && far('sleeper') > STORY_M.sleeper;
}

/** The leader's: who comes, when, and when she has had enough of waiting. */
function lead(dt: number) {
  const ship = GameMethods.ship?.hull();
  if (!ship) return;
  if (!on) {
    if (helm() !== NOBODY && Math.hypot(ship.vx, ship.vz) > UNDER_WAY_MPS) sailed += dt;
    if (sailed < (record().n ? NEXT_S : FIRST_S) || (tries += dt) < 1) return;
    tries = 0;
    start = mayCome() ? horizon(ship, deep) : null;
    if (!start) return;
    n = record().n; taken = 0; t = 0; lost = 0; comes = false; on = true; burns.length = 0;
    Object.assign(place, { x: ship.x, z: ship.z });
    Object.assign(foe.hull, { x: start.x, z: start.z }); // for whoever asks how near she is before her first step
    arrives();
    return;
  }
  Object.assign(place, { x: ship.x, z: ship.z });
  t += dt;
  const was = comes, u = trick('ram') ? charging(t) : -1;
  comes = u >= 0;
  if (comes && !was) warns();
  const crew = players().some((p) => p.alive && !p.away && (p.self ? GameMethods.ship?.aboard() : GameMethods.ship?.bears(p)));
  const gone = ship.sky > 0.5 || !crew || Math.hypot(ship.x - foe.hull.x, ship.z - foe.hull.z) > LOST_M;
  lost = gone ? lost + dt : 0;
  if (lost > (ship.sky > 0.5 ? SKY_S : LOST_S)) leaves(ship.sky > 0.5 ? 'raid.unfair' : 'raid.off');
}

onAct('captains.blow', (_args, by) => {
  // Two who hit her at once are one blow, as two of one player's are.
  if (!on || Math.hypot(by.x - foe.hull.x, by.z - foe.hull.z) > PART_M || worldNow() - blownAt < 1200) return;
  blownAt = worldNow();
  taken += 1;
  const last = taken >= wholeOf(n);
  foe.struck(last);
  if (!last) return;
  const { round } = foeOf(n), { suit } = record();
  on = comes = false; sailed = 0;
  useGameStore.setState({ missions: { ...state().missions, captains: { n: n + 1, suit: round ? suit : FIRST_SUIT + n } } });
});
/** Whose sails the ship wears, one of theirs or none: asked for of the old captain (missions/maps/run.ts). */
onAct('captains.suit', (suit) => { const r = record(), to = readRaids({ n: r.n, suit }); if (to.suit !== r.suit) useGameStore.setState({ missions: { ...state().missions, captains: to } }); });

// One more sunk, on every page: whoever had a part in it is paid there.
let world: unknown = null, sunk = 0;
useGameStore.subscribe((s) => {
  const r = s.missions?.captains as { n?: number } | undefined, many = r?.n ?? 0;
  if (s.worldLoadedAt !== world) { world = s.worldLoadedAt; sunk = many; on = comes = false; sailed = 0; burns.length = 0; foe.reset(); if (s.raid) useGameStore.setState({ raid: null }); return; }
  if (many === sunk) return;
  const one = many === sunk + 1;
  sunk = many;
  if (!one) return;
  n = many - 1;
  burns.length = 0; // it is over, and nobody should fall after they have won
  if (!leadsWorld()) { taken = wholeOf(n); foe.struck(true); on = false; }
  if (near()) queueMicrotask(wins);
});
function wins() {
  const s = state(), { coins, xp } = purseOf(n), { who: { name }, round } = foeOf(n), left = Math.max(0, CAPTAINS.length - sunk), vars = { who: said(name), coins, left };
  s.addCoins(coins); s.grantXP(xp, 'Quest'); s.addToInventory(CRATE, 1);
  s.triggerCameraShake?.(0.9);
  // Once she has gone under: it is worth watching.
  setTimeout(() => {
    useGameStore.setState({ missionCard: { id: name, at: worldNow(), title: 'raid.sunk', text: round ? 'raid.sunk.again' : left ? 'raid.sunk.text' : 'raid.sunk.all', vars } });
    s.playSpatialSound?.('missionWon', [me().x, me().y, me().z], 1, 60);
  }, 2600);
}

const target: Target = { x: 0, y: 0, z: 0, vx: 0, vz: 0, meets: (p) => foe.meets(p), spell: (p) => foe.meets(p, 0.8) && (foe.strike(p), true) };
onBlast((p, r) => { if (on && foe.meets(p, r * 0.35)) foe.strike(p); });

/** What her shots leave on the water, and what that does to this page's own player. */
function burn() {
  const now = worldNow();
  for (const s of foe.landed) { gun.landed.push({ x: s.x, y: SEA_LEVEL, z: s.z, water: true }); if (foeOf(n).who.trick === 'tar') burns.push({ x: s.x, z: s.z, till: now + BURNS_MS }); }
  foe.landed.length = 0;
  while (burns.length && burns[0].till < now) burns.shift();
  if (!burns.length || now - singedAt < SINGES_MS || state().isAlive === false) return;
  const ship = GameMethods.ship?.aboard() ? GameMethods.ship.hull() : null, p = ship ?? me();
  if (!ship && me().y > SEA_LEVEL + 2.5) return;
  if (burns.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < BURNS_M)) { singedAt = now; state().damagePlayer?.(health(0.4 * hurtOf(n)), who(), { x: p.x, y: SEA_LEVEL, z: p.z }, 'ghost-shot'); }
}

/** The next of them comes as soon as there is room for her: a test's, or a film's. */
export const hasten = () => { sailed = 1e3; };

/** One frame of it, `dt` seconds of world time. */
export function stepRaid(dt: number) {
  if (!(dt > 0)) return;
  if (leadsWorld()) lead(dt);
  foe.step(dt);
  burn();
  const up = on && foe.shown();
  Object.assign(target, { x: foe.hull.x, y: foe.hull.y + 1.6, z: foe.hull.z, vx: foe.hull.vx, vz: foe.hull.vz });
  setTargets(up ? [target] : [], 'captain');
  if (up && state().isAlive === false && !died && near()) { died = true; say('raid.won'); }
  const was = state().raid, is = up && near() ? { n, whole: wholeOf(n), left: wholeOf(n) - taken, comes, at: foe.hull } : null;
  if (was?.n !== is?.n || was?.left !== is?.left || was?.comes !== is?.comes || !was !== !is) useGameStore.setState({ raid: is });
}
// A page nobody sees ticks once a second.
whileAway.add((dt) => { for (let left = Math.min(dt, 2); left > 1e-4; left -= 0.25) stepRaid(Math.min(left, 0.25)); });
/** Whose sails she has, and whether she is no ship of this world. */
export const herLook = () => { const { who } = foeOf(n); return { suit: FIRST_SUIT + CAPTAINS.indexOf(who), ghost: !who.paint, paint: who.paint }; };
