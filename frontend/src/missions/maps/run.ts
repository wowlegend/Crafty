// run.ts — the Pirate's Three Maps in the running game: the old captain, the wreck and its kegs, the skull's eyes and its gate, the
// ghost ship (ghost.ts), the fog about Sleeper's Isle, the X and what lies under it, and the secret islands. The story's record
// is the store's `missions.maps` (rules.ts moves it); the parchment that shows it is ui/SeaMapPanel.tsx.
import { BLOWS, FRESH, HOARDS, PIECES, cleared, has, joined, objective, sanitize, step, suits, type MapsStory, type Piece, type Watched } from './rules.ts';
import { survey, surveyOf } from './chart.ts';
import { placesOf, type Flat, type Isle, type MapsSite, type Vec } from './places.ts';
import { FIRST_SUIT, readRaids, suitUp, suitsWon } from '../../ship/foe/captains.ts';
import { SHOT_DAMAGE, makeFoeShip, type FoeGame } from '../../ship/foe/foeShip.ts';
import { missionKit } from '../kit.ts';
import { missionRuns } from '../live.ts';
import { dueIn } from '../../game/story.ts';
import type { Line } from '../../i18n/i18n.ts';
import type { CardId, CompassMark, MissionDeps } from '../types.ts';
import type { Hull } from '../../ship/sail.ts';
import { NOBODY, helm, sailsHere } from '../../ship/crew.ts';
import { gun, onBlast, setTargets, type Target } from '../../ship/gun.ts';
import { act as request, inSession, leadsWorld, onAct } from '../../net/role.js';
import { me, players } from '../../net/players.js';
import { whileAway } from '../../net/heartbeat.ts';
import { isHostile } from '../../combat/targeting.ts';
import { blockingSurfaceUp } from '../../input/inputLive.ts';
import { surfaceBlockAt } from '../../world/climate.js';
import { seaCalm } from '../../sea/seaCalm.ts';
import { SEA_LEVEL } from '../../world/oceanProfile.js';
import type { VoiceName } from '../../audio/voiceNames.ts';
import type { GameState } from '../../store/gameState.ts';
import { wrapAngle } from '../../utils/maths.ts';

type MapsGame = FoeGame & Partial<Pick<GameState, 'missions' | 'missionHere' | 'giantFight' | 'missionCard' | 'addNotification' | 'setShowSeaMap' | 'playerRigidBodyRef' | 'grantXP' | 'addCoins' | 'addToInventory' | 'spawnMob' | 'bossTier' | 'bossDefeated'>>;
interface Foe { missionAt?: string; health: number; position: Vec }

export const REWARD = Object.freeze({ piece: { xp: 160, coins: 60 }, done: { xp: 900, coins: 600 }, woke: { xp: 500, coins: 200 }, hoard: { xp: 60, coins: 120 } });
/** Who guards what: creatures and where each stands about it, metres in the sea's own frame. */
const CREW: Record<Watched, readonly (readonly [type: string, u: number, v: number])[]> = {
  // Those that come to the player: one that stands off does it through the planks.
  wreck: [['zombie', -13, 0.5], ['zombie', 11.5, -1], ['skitterling', -12, -4], ['skitterling', 10.5, -4], ['skitterling', -12.5, 2.5]],
  skull: [['skeleton', -4.2, 0.6], ['skeleton', 4.2, 0.6], ['zombie', 0, -2.4], ['skitterling', -3, -4.4], ['skitterling', 3, -4.4]],
};
const CREW_M = 70, WATCH_M = 16, TALK_M = 4.8, BOX_M = 3.6, FUSE_MS = 1500, BLAST_M = 8, DIG_REST_MS = 850;
/** A ship nearer the Sleeper's middle than this is turned by the fog, until the map is whole. */
const FOG_M = 112;
const EYE_UP = 1.7;
/** The ship is out of reach of a player on foot past this, metres. */
const STRANDED_M = 85;
const SHORE_M = 9;

export type MapsRun = ReturnType<typeof makeMaps>;

export function makeMaps(deps: MissionDeps<MapsGame>) {
  const { getState, now, methods } = deps;
  const id = 'maps';
  /** Where a friend must be for each event to be theirs to raise: by the thing itself, a spell's or a ball's flight off at most. */
  const reaches = (by: Vec, event: string) => {
    const s = site();
    if (!s) return false;
    const w = placesOf(s), by_ = (q: Flat, m: number) => Math.hypot(by.x - q.x, by.z - q.z) < m;
    switch (event) {
      case 'seen': case 'sail': return by_(w.captain, 16);
      case 'wreck': return by_(w.kegs, 90);
      case 'eye': return w.eyes.some((e) => by_(e, 110));
      case 'blow': return by_(ghost.hull, 130);
      case 'piece': return by_(w.wreckBox, 16) || by_(w.caveBox, 16) || by_(bottleAt(), 30);
      case 'island': return by_(w.isle('sleeper'), w.isle('sleeper').r + 20);
      case 'dig': case 'chest': return by_(w.x, 16);
      case 'hoard': return w.hoards.some((h) => by_(h, 16));
      default: return false;
    }
  };
  // Whoever leads the world says whether its giant's time has come: a friend's older page always asks for it.
  const kit = missionKit<MapsStory, MapsSite, string>(id, { sanitize, step: (s, event, arg) => step(s, event, arg === 'giant' && !wakes() ? null : arg), fresh: FRESH, leads: ['heard', 'clear'], reaches }, deps, changedTo);
  const { record, ask, site } = kit;
  const ship = () => methods.ship ?? null;
  const at = () => placesOf(site()!);

  // This browser's own, none of it saved.
  let focus: Piece = 'wreck';
  let fuse = -Infinity, dugAt = -Infinity, chestAt = -Infinity, talkedAt = -Infinity, chartAt = 0, foggedAt = -Infinity, framedAt = -Infinity, wrecked = -Infinity;
  let taken: { piece: Piece; at: number } | null = null, waiting: { card: CardId; at: number } | null = null;
  const guard: Record<Watched, 'none' | 'up'> = { wreck: 'none', skull: 'none' };

  const sound = (name: VoiceName, p: Vec, rate = 1, reach = 40) => getState().playSpatialSound?.(name, [p.x, p.y + 1, p.z], rate, reach);
  const by = (p: Flat, q: Flat, m: number) => Math.hypot(p.x - q.x, p.z - q.z) < m;
  const reach = (p: Vec, q: Vec, m: number) => by(p, q, m) && Math.abs(p.y - 0.8 - q.y) < 3.4;
  const toSea = (p: Flat) => { const l = kit.local(p.x, SEA_LEVEL, p.z); return { x: l.x, z: l.z }; };
  const afoot = () => !ship()?.aboard();
  const foes = (where: string) => (kit.mine() as Foe[]).filter((e) => e.missionAt === where);

  const ghost = makeFoeShip({
    getState, now, ship, ways: {
      vessel: 'ghost', called: () => 'The Soggy Duchess', whole: () => BLOWS, shots: () => (record().ghost >= 3 ? 5 : 3), rest: () => 5 - 0.25 * record().ghost, damage: () => SHOT_DAMAGE,
      voices: { song: 'ghostSong', howl: 'ghostHowl', hurt: 'ghostHurt', sink: 'ghostSink' },
    }, reef: () => (site() ? at().isle('reef') : null), blows: () => record().ghost,
    blow: () => { ask('blow', toSea(ghost.hull)); },
  });

  /** The powder goes up: whoever stands by it is thrown to the blast's edge, singed in nothing but pride. */
  function thrownClear() {
    const k = at().kegs, p = me(), d = Math.hypot(p.x - k.x, p.z - k.z) || 1;
    if (d > BLAST_M || !p.alive || !afoot()) return;
    const by = Math.min(44, (BLAST_M - d) * 8) / d; // a shove runs down at 8 a second (player/stride.ts), so an eighth of it is how far it carries
    getState().playerRigidBodyRef?.current?.applyImpulse?.({ x: (p.x - k.x) * by, y: 9, z: (p.z - k.z) * by });
  }

  function changedTo(before: MapsStory, after: MapsStory) {
    const won = (f: keyof MapsStory) => !!after[f] && !before[f];
    const here = kit.here();
    if (won('heard') && !after.seen) kit.announce();
    if (won('seen') && here && by(me(), at().captain, 12)) { kit.card('mission.maps.card.seen'); chartAt = now() + 5200; }
    if (won('wreck')) { wrecked = now(); if (here) { sound('kegBoom', at().kegs, 1, 200); shake(at().kegs, 0.9, 60); soon('mission.maps.card.wreck', 1700); thrownClear(); } }
    if (after.eyes !== before.eyes && here) {
      const lit = after.eyes & ~before.eyes;
      at().eyes.forEach((e, i) => { if (lit & (1 << i)) sound('eyeLit', e, i ? 1.12 : 1, 220); });
      if (after.eyes === 3) kit.card('mission.maps.card.gate'); else kit.say('mission.maps.said.eye');
    }
    for (const k of ['wreck', 'skull'] as const) if (cleared(after, k) && !cleared(before, k) && here && by(me(), k === 'wreck' ? at().wreck : at().caveMiddle, CREW_M)) kit.say(`mission.maps.said.${k}Clear`);
    if (after.ghost !== before.ghost) {
      ghost.struck(after.ghost >= BLOWS);
      if (here && after.ghost >= BLOWS) soon('mission.maps.card.sunk', 3200);
      else if (here && after.ghost === 3) kit.say('mission.maps.said.angry');
    }
    // Paid first, and wherever they are: what a friend wins for the leader's world is won once (kit.pay).
    for (const p of PIECES) if (has(after, p) && !has(before, p)) {
      kit.pay(REWARD.piece);
      if (!here) continue;
      taken = { piece: p, at: now() };
      sound('mapPiece', me(), 1, 40);
      kit.card(`mission.maps.card.${p === 'wreck' ? 'box' : p}`);
      // The map comes up by itself for whoever was there to win it: the others may be in the middle of anything.
      if (by(me(), p === 'wreck' ? at().wreckBox : p === 'skull' ? at().caveBox : bottleAt(), 30)) chartAt = now() + 3000;
    }
    if (won('island')) kit.card('mission.maps.card.island');
    if (after.digs > before.digs && here) { dugAt = now(); sound('blockBreak:sand', at().x, 0.8, 40); shake(at().x, 0.12, 12); if (!after.dig) kit.say(after.digs > 1 ? 'mission.maps.said.dig2' : 'mission.maps.said.dig1'); }
    if (won('dig')) {
      chestAt = now();
      if (after.done) kit.pay(REWARD.woke);
      else if (here) { sound('mapPiece', at().x, 0.8, 40); kit.say('mission.maps.said.chest'); }
    }
    if (won('done') && before.dig) { kit.pay(REWARD.done); sound('missionWon', me(), 1, 80); sound('coin', me(), 0.8, 40); kit.card('mission.maps.card.done'); }
    if (after.hoards !== before.hoards) {
      kit.pay(REWARD.hoard);
      if (!here) return;
      sound('mapPiece', me(), 1.2, 40); sound('coin', me(), 1, 30);
      kit.card(`mission.maps.card.sail${after.sail as 1 | 2 | 3 | 4 | 5}`);
    }
  }
  /** A card a moment late: on a small screen it would stand in front of the very thing it is about. */
  const soon = (card: CardId, ms: number) => { waiting = { card, at: now() + ms }; };
  const shake = (p: Flat, weight: number, m: number) => { const d = Math.hypot(me().x - p.x, me().z - p.z); if (d < m) getState().triggerCameraShake?.(weight * (1 - (d / m) * 0.7)); };

  /** The piece the player is after: the one whose ground they are on, else the last one, else the nearest still to win. */
  const piece = (): Piece | null => {
    const r = record(), p = me(), left = PIECES.filter((k) => !has(r, k));
    if (!left.length) return null;
    const near = (k: Piece) => { const i = at().isle(k); return Math.hypot(p.x - i.x, p.z - i.z) - i.r; };
    const on = left.find((k) => near(k) < 75);
    if (on) focus = on;
    else if (!left.includes(focus) || near(focus) > 330) focus = left.reduce((a, b) => (near(b) < near(a) ? b : a));
    return focus;
  };
  /** Whether a strongbox is still watched: one that has backed off from it does not hold the player up. */
  const barred = (k: Piece) => {
    if (k === 'reef' || has(record(), k)) return false;
    const box = k === 'wreck' ? at().wreckBox : at().caveBox;
    return foes(k).some((e) => by(e.position, box, WATCH_M));
  };

  /** The next corner of the path up to the open jaw, for whoever is still below it: straight at the jaw is a cliff. */
  const climb = () => { const y = me().y; return kit.here() ? at().climb.find((c) => c.y > y) : undefined; };
  /** The island whose sand the player stands on, or null. */
  const ashore = (): Isle | null => { const p = me(); return site()!.islands.find((i) => by(p, i, i.r + 7)) ?? null; };
  /** The island the player is on with its ship out of reach, or null. */
  const cutOff = (): Isle | null => {
    const door = ship(), i = afoot() ? ashore() : null;
    if (!i || !door || me().y < SEA_LEVEL + 1) return null;
    return by(door.hull(), me(), STRANDED_M) ? null : i;
  };
  /** Whether the player's own feet still have something to do on an island. */
  const busyOn = (i: Isle) => {
    const r = record(), n = Number(i.id.replace('secret', ''));
    if (n) return !(r.hoards & (1 << (n - 1)));
    if (i.id === 'sleeper') return joined(r) && !r.done;
    return !has(r, i.id as Piece) && (i.id !== 'reef' || r.ghost >= BLOWS);
  };
  /** The same, once the island has nothing more: the ship is what the player wants. */
  const stranded = () => { const i = cutOff(); return i && !busyOn(i) ? i : null; };
  const bottleAt = (): Flat => {
    const b = record().bottle;
    if (!b) return at().drift;
    return kit.world({ x: b.x, h: 0, z: b.z });
  };
  /** Whether the last spade here wakes what sleeps under the X: this is all its story still waits for. Else it finds the pirates' own chest. */
  const wakes = () => { const { missions, bossTier, bossDefeated } = getState(); return missionRuns().giant != null && dueIn('giant', { missions: { ...missions, maps: { done: true } }, bossTier, bossDefeated }); };
  /** Whether a place is in one of the skull's sockets (skull.ts), from its brow to the lamp at its back, `more` metres about it. */
  const inSocket = (p: Vec, i: number, more: number) => {
    const s = at().skull, c = Math.cos(s.yaw), n = Math.sin(s.yaw), dx = p.x - s.x, dz = p.z - s.z;
    const u = dx * c - dz * n, v = dx * n + dz * c, h = p.y - SEA_LEVEL;
    return Math.abs(u - (i ? 7.6 : -7.6)) < 4 + more && h > 16.6 - more && h < 25.6 + more && v > 2.5 - more && v < 13.6 + more;
  };
  const eyeMiddle = (i: number): Vec => { const e = at().eyes[i]; return { x: e.x, y: e.y + EYE_UP, z: e.z }; };

  // ---- What the ship's gun, a spell or a blade does to it -------------------------------------------------------------------

  const targets: Target[] = [];
  const duchess: Target = { x: 0, y: 0, z: 0, vx: 0, vz: 0, meets: (p) => ghost.meets(p) };
  /** The leader's browser flies a friend's cannonballs too, wherever its own player is. */
  const watched = () => kit.here() || (leadsWorld() && helm() > 0);
  /** What a ball may be wanted for from where the ship is now. */
  const aimAt = () => {
    const h = ship()?.hull(), r = record();
    targets.length = 0;
    if (h && site() && watched()) {
      const p = at();
      if (!r.wreck && by(h, p.kegs, 190)) targets.push({ ...p.kegs, y: p.kegs.y + 0.8, meets: (b) => Math.hypot(b.x - p.kegs.x, b.y - p.kegs.y - 0.8, b.z - p.kegs.z) < 2.4 });
      for (const i of [0, 1]) if (!(r.eyes & (1 << i)) && by(h, p.eyes[i], 190)) { const e = eyeMiddle(i); targets.push({ ...e, meets: (b) => Math.hypot(b.x - e.x, b.y - e.y, b.z - e.z) < 2.2 }); }
      if (r.ghost < BLOWS && ghost.shown()) targets.push(duchess);
    }
    setTargets(targets, 'maps');
  };
  /** Something that burns or bursts came down at `p`, `r` metres about it. */
  const burst = (p: Vec, r: number) => {
    if (!site() || !watched()) return false;
    const rec = record(), w = at();
    let told = false;
    if (!rec.wreck && Math.hypot(p.x - w.kegs.x, p.y - w.kegs.y, p.z - w.kegs.z) < r + 1.2) told = ask('wreck') || told;
    for (const i of [0, 1]) if (!(rec.eyes & (1 << i)) && inSocket(p, i, r * 0.5)) told = ask('eye', i) || told;
    if (rec.ghost < BLOWS && ghost.meets(p, r * 0.4)) told = ghost.strike() || told;
    return told;
  };
  let quiet = onBlast((p, r) => { burst(p, r); });

  // ---- The ship, called or brought back -------------------------------------------------------------------------------------

  /** Whether anybody but player `id` is sailing her or standing on her: she is never taken from under them, unless their page is out of sight. */
  const held = (id: number) => (helm() !== NOBODY && helm() !== id) || players().some((p) => p.id !== id && p.alive && !p.away && !!ship()?.bears(p));
  onAct('missions.mapsShip', (where: unknown, by) => {
    const door = ship(), s = site();
    if (!door || !s || held(by.id)) return;
    const isle = s.islands.find((i) => i.id === where);
    if (isle) door.moor({ x: isle.land.x, z: isle.land.z, yaw: isle.land.yaw });
    else if (where === 'cove') door.moor(s.cove.berth);
  });

  /** She lies at the beach of another player who is ashore: a fall elsewhere does not take her from them, though a whistle does. */
  const theirs = () => { const h = ship()?.hull(); return !!h && players().some((p) => !p.self && p.alive && by(h, p, STRANDED_M)); };
  /** Where the sea carries whoever fell at `fell`; null where the fall is not the sea's. */
  const washedTo = (fell: Vec) => {
    const s = site();
    if (!s || !kit.here() || Math.hypot(fell.x - s.x, fell.z - s.z) > 520) return null;
    // The sea reaches in under a coast that is the world's own land: a fall there is the nearest light's.
    const hull = ship()?.hull();
    if (!seaCalm(fell.x, fell.z) && !(hull && by(fell, hull, 12))) return null;
    const isle = s.islands.reduce((a, b) => (Math.hypot(fell.x - b.x, fell.z - b.z) < Math.hypot(fell.x - a.x, fell.z - a.z) ? b : a));
    return Math.hypot(fell.x - s.cove.x, fell.z - s.cove.z) < Math.hypot(fell.x - isle.x, fell.z - isle.z) - isle.r ? 'cove' as const : isle;
  };
  let lay: Flat | null = null;
  /** She is gone from the beach of the player who is ashore: a friend had her come to theirs. */
  const missed = () => {
    const h = ship()?.hull(), was = lay;
    lay = h ? { x: h.x, z: h.z } : null;
    if (h && was && kit.here() && by(was, me(), STRANDED_M) && !by(h, was, 25) && cutOff()) kit.say('mission.maps.said.gone');
  };

  // ---- Once a frame ----------------------------------------------------------------------------------------------------------

  /** Until the map is whole the fog takes the wheel, kindly, and puts her head back to the open sea. */
  const fog = (dt: number) => {
    const door = ship(), s = at().isle('sleeper');
    // Whoever is on the island already has her come to its beach, and there she may lie: only one who steers her is turned about.
    if (!door || joined(record()) || helm() === NOBODY) return;
    const h = door.hull() as Hull, dx = h.x - s.x, dz = h.z - s.z, d = Math.hypot(dx, dz) || 1;
    if (d > FOG_M) return;
    const nx = dx / d, nz = dz / d, into = h.vx * nx + h.vz * nz, deep = Math.min(1, (FOG_M - d) / 16);
    if (sailsHere()) {
      const push = (into < 9 ? 26 : 0) * (0.35 + deep) * dt, turn = Math.atan2(-nx, -nz) - h.yaw;
      h.vx += nx * push; h.vz += nz * push;
      h.yaw += wrapAngle(turn) * Math.min(1, 2.2 * dt);
    }
    if (door.aboard() && now() - foggedAt > 14000) { foggedAt = now(); kit.say('mission.maps.said.fog'); sound('fogBreath', { x: h.x, y: h.y, z: h.z }, 1, 60); }
  };

  const frame = (dt: number) => {
    framedAt = now();
    if (!site()) return;
    ghost.step(dt);
    for (const s of ghost.landed) gun.landed.push({ x: s.x, y: SEA_LEVEL, z: s.z, water: true });
    ghost.landed.length = 0;
    duchess.x = ghost.hull.x; duchess.y = ghost.hull.y + 1.6; duchess.z = ghost.hull.z; duchess.vx = ghost.hull.vx; duchess.vz = ghost.hull.vz;
    fog(dt);
    if (fuse > 0 && now() > fuse) { fuse = -Infinity; ask('wreck'); }
  };

  // Out of sight this page ticks once a second, and she would sail a quarter of it.
  whileAway.add((dt) => {
    if (!site()) return;
    framedAt = now();
    for (let left = Math.min(dt, 2); left > 1e-4; left -= 0.25) ghost.step(Math.min(left, 0.25));
    if (kit.here()) fog(Math.min(dt, 0.25));
  });

  const guards = () => {
    const r = record(), p = at();
    // One that found its way up onto the rock can be neither fought nor waited for. One that came down the path after a player can.
    kit.sweep((e) => (e as Foe).missionAt === 'skull' && (e as Foe).position.y - p.caveMiddle.y > 6);
    for (const where of ['wreck', 'skull'] as const) {
      const open = where === 'wreck' ? r.wreck && now() - wrecked > 1200 : r.eyes === 3;
      const middle: Vec = where === 'wreck' ? p.wreck : p.caveMiddle;
      const near = players().filter((q) => q.alive && by(q, middle, CREW_M));
      if (!near.length || has(r, where) || cleared(r, where)) { if (guard[where] !== 'none') { kit.sweep((e) => (e as Foe).missionAt === where); guard[where] = 'none'; } continue; }
      if (guard[where] === 'up' && !foes(where).length) { ask('clear', where); continue; } // kept in the record: they stay beaten
      if (guard[where] !== 'none' || !open || !near.some((q) => by(q, middle, where === 'wreck' ? 21 : 19) && q.y > middle.y - 1 && !(q.self ? ship()?.aboard() : ship()?.bears(q)))) continue; // one who sails by is not ashore
      for (const [type, u, v] of CREW[where]) {
        const c = Math.cos(site()!.yaw), s = Math.sin(site()!.yaw), x = middle.x + u * c + v * s, z = middle.z - u * s + v * c;
        // The land's own height is the rock's over the cave: there they stand on its floor.
        kit.place(type, kit.local(x, where === 'skull' ? middle.y : (surfaceBlockAt(x, z).groundY as number) + 0.5, z), { missionAt: where });
      }
      guard[where] = foes(where).length ? 'up' : 'none';
    }
  };

  /** With friends in, the world runs on behind the map: whether something here would strike the player who looks at it. */
  const beset = () => inSession() && deps.mobs().some((e) => isHostile(e) && by(e.position, me(), 22));

  const tick = () => {
    if (!site()) return;
    const r = record(), t = now(), p = me();
    if (r.heard || kit.here()) survey(surveyOf(site()!), 2); // sounded by the time the map is opened, which would stand still for it
    if (chartAt && t > chartAt) {
      if (!kit.here() || blockingSurfaceUp(getState()) || t > chartAt + 15000) chartAt = 0;
      else if (!ghost.fighting() && !beset()) { chartAt = 0; getState().setShowSeaMap?.(true); }
    }
    if (waiting && t > waiting.at) { if (kit.here()) kit.card(waiting.card); waiting = null; }
    kit.hearOfIt();
    aimAt();
    missed();
    // The leader sails the ghost ship for a friend at the reef, wherever the leader is.
    if (t - framedAt > 600) { ghost.step(Math.min(0.25, (t - framedAt) / 1000)); if (kit.here()) fog(0.25); }
    if (kit.here() && ghost.fighting() && t - ghost.metAt() < 400 && !r.ghost) kit.card('mission.maps.card.ghost');
    // What a browser's own player walks up to is theirs to ask for.
    if (kit.here() && getState().isAlive !== false) {
      if (r.ghost >= BLOWS && !r.m3 && ghost.bottled()) { const b = bottleAt(), h = ship()?.aboard() ? ship()!.hull() : p; if (by(h, b, ship()?.aboard() ? 11 : 4)) ask('piece', 'reef'); }
      if (joined(r) && !r.island && by(p, at().isle('sleeper'), at().isle('sleeper').r) && afoot() && p.y > SEA_LEVEL + 1.4 && p.y < SEA_LEVEL + 60) ask('island'); // and not over it, on the Isleback
    }
    if (leadsWorld()) guards();
  };

  /** Whether this mission answers the player's hand: where it has them, and on the giant's island while that sleeps. */
  const answers = () => kit.here() || (getState().missionHere === 'giant' && !getState().giantFight);
  /** What of the story is in reach of the player's hand. */
  const inHand = () => {
    const r = record(), p = me(), w = at();
    if (by(p, w.captain, TALK_M) && Math.abs(p.y - w.captain.y) < 4) return { what: 'captain' } as const;
    if (!r.m1 && r.wreck && reach(p, w.wreckBox, BOX_M)) return { what: 'box', which: 'wreck' } as const;
    if (!r.m2 && r.eyes === 3 && reach(p, w.caveBox, BOX_M)) return { what: 'box', which: 'skull' } as const;
    if (joined(r) && !r.done && reach(p, w.x, TALK_M)) return { what: 'x' } as const;
    for (let i = 0; i < HOARDS; i++) if (!(r.hoards & (1 << i)) && reach(p, w.hoards[i], BOX_M)) return { what: 'hoard', i } as const;
    const isle = cutOff();
    return isle && by(p, isle.land.shore, SHORE_M) ? { what: 'whistle', isle } as const : null;
  };

  /** What the captain says to whoever comes back to him. */
  const captainSays = (): CardId => {
    const r = record();
    if (r.done) return 'mission.maps.card.captain.done';
    if (joined(r)) return 'mission.maps.card.captain.joined';
    return `mission.maps.card.captain.${piece() ?? 'wreck'}`;
  };

  return {
    id, site, record, ask, changed: kit.changed, frame, tick, ghost,
    places: () => (site() ? at() : null),
    wake: 560,
    middle: () => { const s = site(); return s && { x: s.x, z: s.z }; },
    piece, barred, bottleAt,
    /** When things happened here, for what draws them (world ms, or -Infinity). */
    times: () => ({ fuse, chest: chestAt, talked: talkedAt, wrecked, taken }),
    goal(): Line | null {
      if (!site()) return null;
      const k = piece();
      if (stranded()) return 'mission.maps.go.whistle';
      const say = objective(record(), k, k ? barred(k) : false);
      return say === 'mission.maps.go.cave' && climb() ? 'mission.maps.go.path' : say;
    },
    leaving: () => record().done && kit.here() && !!stranded(),
    /** What Talk would do where the player stands, in a word or two, for the line on screen. */
    offer(): Line | null {
      const h = site() && answers() && !ship()?.steering() ? inHand() : null;
      if (!h) return null;
      return `act.${h.what === 'captain' || h.what === 'whistle' ? h.what : h.what === 'x' && !record().dig ? 'dig' : 'hoard'}`;
    },
    use() {
      if (!site() || !answers()) return false;
      const r = record(), p = me(), w = at(), t = now(), h = inHand();
      if (!h) return false;
      if (h.what === 'captain') {
        talkedAt = t;
        sound('captainHm', w.captain, 0.95 + 0.1 * Math.random(), 20);
        if (!r.seen) { ask('seen'); return true; }
        const q = ship()?.hull(), raids = getState().missions?.captains, own = [...suits(r), ...suitsWon(readRaids(raids).n)];
        if (q && !by(q, site()!.cove.berth, 60) && afoot() && !held(me().id)) { request('missions.mapsShip', 'cove'); kit.card('mission.maps.card.captain.ship'); return true; }
        if (r.done && own.length > 1) {
          // Her hoards' sails are this story's to hoist, and the captains' theirs (ship/foe/raid.ts).
          const next = own[(own.indexOf(suitUp(getState().missions)) + 1) % own.length];
          request('captains.suit', next >= FIRST_SUIT ? next : 0);
          if (next < FIRST_SUIT) ask('sail', next);
          sound('mapPiece', w.captain, 0.8, 20); kit.card('mission.maps.card.captain.sails'); return true; }
        kit.card(captainSays());
        return true;
      }
      if (h.what === 'box') {
        if (barred(h.which)) { kit.say('mission.maps.said.first'); return true; }
        return ask('piece', h.which);
      }
      if (h.what === 'x') {
        if (t - dugAt < DIG_REST_MS || (r.dig && t - chestAt < 1600)) return true;
        return r.dig ? ask('chest') : ask('dig', wakes() ? 'giant' : null);
      }
      if (h.what === 'hoard') return ask('hoard', h.i);
      sound('whistle', p, 1, 60);
      if (held(me().id)) { kit.say('mission.maps.said.taken'); return true; }
      request('missions.mapsShip', h.isle.id);
      getState().addNotification?.('mission.maps.said.whistle', 'quest');
      return true;
    },
    struckBySpell: (p: Vec) => burst(p, 1.4),
    /** A blade in the kegs strikes a spark: long enough to run. */
    swing(from: Vec, dir: Vec) {
      if (!site() || !kit.here() || record().wreck) return false;
      const k = at().kegs, dx = k.x - from.x, dz = k.z - from.z, d = Math.hypot(dx, dz) || 1;
      if (d > 4 || Math.abs(from.y - k.y) > 3.5 || (dx * dir.x + dz * dir.z) / (d * (Math.hypot(dir.x, dir.z) || 1)) < 0.5) return false;
      if (fuse < 0) { fuse = now() + FUSE_MS; sound('fuse', k, 1, 40); kit.say('mission.maps.said.fuse'); }
      return true;
    },
    /** What a click is a blow or a spell at, and not a block: the kegs, and an eye still dark. */
    bellAhead(from: Vec, dir: Vec) {
      if (!site() || !kit.here()) return false;
      const r = record();
      for (const i of [0, 1]) {
        const e = eyeMiddle(i), dx = e.x - from.x, dy = e.y - from.y, dz = e.z - from.z, d = Math.hypot(dx, dy, dz);
        if (!(r.eyes & (1 << i)) && d < 40 && (dx * dir.x + dy * dir.y + dz * dir.z) / (d * (Math.hypot(dir.x, dir.y, dir.z) || 1)) > 0.965) return true;
      }
      if (r.wreck) return false;
      const k = at().kegs, dx = k.x - from.x, dz = k.z - from.z, d = Math.hypot(dx, dz) || 1;
      return d < 4 && (dx * dir.x + dz * dir.z) / (d * (Math.hypot(dir.x, dir.z) || 1)) > 0.8;
    },
    /** A fall on the sea washes up on the nearest island's landing, or at the cove. */
    riseAt(fell: Vec) {
      const to = washedTo(fell);
      if (!to) return null;
      const p = to === 'cove' ? site()!.cove.oldMan : to.land.shore;
      return { kind: 'mission', x: p.x, y: p.y, z: p.z };
    },
    /** The ship goes there with them, unless a friend ashore needs her. */
    rose(fell: Vec) {
      const to = washedTo(fell);
      if (to && !theirs()) request('missions.mapsShip', to === 'cove' ? to : to.id);
    },
    mark(): CompassMark | null {
      const s = site(), r = record();
      if (!s || (!r.heard && !kit.here()) || r.done) return null;
      const w = at(), to = (p: Flat, key: Line, hideWithin = 6): CompassMark => ({ x: p.x, z: p.z, key, hideWithin });
      if (!r.seen) return to(w.captain, 'compass.maps.captain');
      const left = kit.here() ? stranded() : null;
      if (left) return to(left.land.shore, 'compass.maps.shore', 4);
      if (joined(r)) return !r.island ? to(w.isle('sleeper').land, 'compass.maps.sleeper', 20) : to(w.x, 'compass.maps.x', 3);
      const k = piece()!;
      if (k === 'reef') return r.ghost >= BLOWS ? to(bottleAt(), 'compass.maps.bottle', 6) : to(ghost.shown() && kit.here() ? ghost.hull : w.isle('reef'), 'compass.maps.reef', 20);
      if (k === 'wreck') return to(r.wreck ? w.wreckBox : w.kegs, 'compass.maps.wreck');
      if (r.eyes !== 3) return to(w.isle('skull'), 'compass.maps.skull', 24);
      const up = climb();
      return to(up ?? w.caveBox, 'compass.maps.skull', up ? 3 : 6);
    },
    away() { setTargets([], 'maps'); },
    reset() {
      fuse = dugAt = chestAt = talkedAt = foggedAt = framedAt = wrecked = -Infinity;
      chartAt = 0; taken = waiting = null; guard.wreck = guard.skull = 'none'; focus = 'wreck';
      quiet(); quiet = onBlast((p, r) => { burst(p, r); });
      ghost.reset();
      kit.reset();
    },
  };
}
