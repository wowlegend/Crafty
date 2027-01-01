// run.ts: the Lantern Road in the running game: the lanterns that carry a player from the village up to today's islands and from each to the next, the
// trial on each, the powers chosen after it, and the end, which is never a death. The world's leader keeps the trials (.claude/rules/coop.md);
// each browser its own player's part: their powers, what they won, their ride and their fall. What a trial shows and says goes from the leader to
// the others' pages (store roadTold), and a stone they ring goes back.
//
// Nobody is held here: a lantern home hangs on every island, and all that was won is in the bag as it falls.
import { islebackDark } from '../../render/islebackShade.ts';
import type { Vector3 } from 'three';
import { lightning, show } from '../../arms/armsWorld.ts';
import type { VoiceName } from '../../audio/voiceNames.ts';
import { EYE_HEIGHT_M } from '../../combat/swingOrigin.ts';
import type { Mob } from '../../ecs/entity.ts';
import { alliesQuery, cratesQuery, lootDropsQuery, xpOrbsQuery } from '../../ecs/world.ts';
import { strikerOf } from '../../fight/greatFoes.ts';
import { GameMethods } from '../../GameMethods.ts';
import { entityName } from '../../game/creatureName.ts';
import { ELITE_RANKS } from '../../game/eliteRank.ts';
import { EVENTS, on } from '../../game/eventBus.ts';
import { FLASK } from '../../game/flasks.ts';
import { settled, story } from '../../game/road.ts';
import { placeBody } from '../../game/kinematicMove.ts';
import { MOB_TYPES } from '../../game/mobTypes.ts';
import { isTouchDevice } from '../../input/touchDevice.ts';
import { useCratesWon } from '../../store/crateWon.ts';
import { RELIC_MAX_TIER, RELIC_PLACES, relicPlaces, type RelicName } from '../../game/relics.ts';
import { t as say, type Line } from '../../i18n/i18n.ts';
import { me, players } from '../../net/players.ts';
import { whileAway } from '../../net/heartbeat.ts';
import { act as request, inSession, leadsWorld, onAct } from '../../net/role.ts';
import { BODIES, strengthOf as lordStrength } from '../../night/lords/rules.ts';
import { aloft } from '../../night/lords/fight.ts';
import { leastHealth, metAs } from '../../night/might.ts';
import { dismount, riding } from '../../pets/ride.ts';
import type { GameState } from '../../store/gameState.ts';
import { leaveTravel } from '../../travel/travel.ts';
import type { Point } from '../../types/place.ts';
import { surfaceBlockAt } from '../../world/climate.ts';
import { missionKit } from '../kit.ts';
import { BOONS, held, offerThree, type BoonId, type Boons } from '../rift/boons.ts';
import { ownsRelic, RELIC_OF, tiersOf } from '../rift/forGood.ts';
import { makeRiftPowers, powersOf } from '../rift/powers.ts';
import type { Offer, Stage } from '../rift/run.ts';
import type { Local, MissionDeps } from '../types.ts';
import { depthOf, paysAt } from '../../game/dark.ts';
import { BOLT, foesUnder, lawful, lawsOf, sizeOf } from './laws.ts';
import { makeLawsHere } from './lawsHere.ts';
import { hoursLeft, roadOn, today } from './on.ts';
import { AGAIN, clockOf, dayOf, farOf, flightOf, FRESH, hangs, isleOf, lampNo, LAST, leastOf, legsOf, nextRoad, payOf, roadOf, sanitize, SONG, step, strengthOf, type Isle, type RoadStory, type Run } from './rules.ts';
import { FLAT_M, groundAt, homeward, homewardAt, LAMP_AT, LANDS_AT, onward, placeOf, REACH_M, singerAt, wayAt, type Homeward } from './shape.ts';
import type { RoadSite } from './site.ts';
import { TRIALS, type Going, type Ring, type TrialView } from './trials.ts';
import { makeTold } from './told.ts';
import { bellAt, BELLS } from './bells.ts';

const BODY_M = 0.97; // the body's middle over the ground it stands on
const FEET_M = BODY_M + EYE_HEIGHT_M;
/** How fast a lantern carries, how high over both ends, and how near its handle one must come. */
const CARRIES_MPS = 15, HOMEWARD_MPS = 21, ONWARD_MPS = 34, OVER_M = 7, TAKES_M = 1.7;
/** How long the island waits for whoever has not chosen a power: their stones stay, and the others may go on. */
const CHOOSE_MOST_MS = 30000;
/** Whose middle is no higher than this over the ground stands on it, and is not still carried there. */
const STANDS_M = 4;
/** So long a crate is waited for before the powers rise beside it. */
const CRATE_MOST_MS = 11000;
/** What finds nobody to leap to or to burst among, and is not offered to one who goes on to the lord. */
const ALONE: readonly BoonId[] = ['burst', 'chain', 'hole'];
/** How long nobody is on the island before the road ends; and while a lantern may still be carrying somebody there. */
const EMPTY_MS = 2500, COMING_MS = 9000;
/** How long after the last blow of a trial the powers rise, and after they are chosen the lanterns come. */
const BREATH_MS = 1400;
/** Till so long after they come to the first island the laws are written out in full: after that there is somebody to look at. */
const LAWS_READ_MS = 900;
/** So soon after a lantern has set them down a fall is not theirs: no ground was under them yet. */
const SET_DOWN_MS = 2500;
/** How long a power's stone rises before it can be taken, and from how far: with a hand, a tap or a blow. Whoever walked up to one to read it used to have it. */
const RISEN_MS = 700, STONE_REACH_M = 3.4;
/** Whoever falls this far under an island is brought back to it, and this is what it costs of their health. */
const CATCH_M = 11, CATCH_COSTS = 0.12;

/** A way on: which of the two, where its lantern hangs, and what waits there. `home` is the one back to the village. */
export interface Way extends Point { readonly side: number; readonly isle: Isle | null; readonly home: boolean; /** The one past the lord: another road, stronger. */ readonly on?: boolean; /** What it pays once a day is theirs already. */ readonly paid?: boolean; /** They have every relic there is. */ readonly known?: boolean }
/** An island as it hangs: which, where, and whether its lantern burns. */
export interface Hung { readonly isle: Isle; readonly at: number; readonly side: number; readonly key: string; readonly mid: Local; readonly here: boolean; readonly next: boolean; readonly lit: boolean }
interface Ride { readonly from: Point; readonly to: Point; readonly at: number; readonly ms: number; readonly lands: 'isle' | 'home'; readonly over?: Homeward }
interface Part { id: number; day: number; at: number; lit: number; coins: number; crates: number; kills: number; boons: Boons; risen: number; over: boolean; since: number; gifts: number; /** When a crate last came down for them. */ crateAt: number; /** They have only a crate to break open before they go on. */ owes: boolean }

export type RoadRun = ReturnType<typeof makeRoad>;

export function makeRoad(deps: MissionDeps<GameState>) {
  const { getState, setState, now } = deps;
  const id = 'lanterns';
  const kit = missionKit<RoadStory, RoadSite, 'heard' | 'seen' | 'begin' | 'lit' | 'open' | 'go' | 'on' | 'end'>(id, { sanitize, step, fresh: FRESH, leads: ['heard', 'begin', 'lit', 'open', 'go', 'on', 'end'] }, deps, (before, after) => changedTo(before, after));
  let hung: { r: RoadStory; s: RoadSite; day: number; list: readonly Hung[] } | null = null; // the last answer of isles(), which is asked many times a frame
  const { record, ask } = kit, powers = makeRiftPowers();
  const site = () => (roadOn && !story.away ? kit.site() : null); // it hangs at home alone

  let trial: Going | null = null, trialOf = '', endedAt = 0, emptyAt = 0, giftAt = 0;
  /** Who has a part in the run, and who of them has chosen: the leader's. */
  const joined = new Set<number>(), ready = new Set<number>();
  let part: Part | null = null, offers: Offer[] = [], offeredAt = -Infinity, keeps = false, ways: Way[] = [], waysAt = -Infinity;
  /** The run they went home from: its lantern does not take them again until they have walked away from it. */
  let leftRun = 0;
  let ride: Ride | null = null, thrown = false, landedAt = -Infinity, cameAt = -Infinity, flashAt = -Infinity;

  // WHERE THINGS ARE
  const frameOf = (day: number, at: number, side: number): Local => placeOf(day, at, side, (roadOf(day).steps[at]?.length ?? 1) > 1);
  /** The island the run is on: where its middle is in the road's frame. */
  const hereOf = (run: Run) => frameOf(run.day, run.at, run.side);
  /** A place of an island's own, over its ground, in the world. */
  const onIsle = (mid: Local, isle: Isle, p: { x: number; z: number }, h = 0): Point => kit.world({ x: mid.x + p.x, h: mid.h + (groundAt(isle, p.x, p.z) ?? 0) + h, z: mid.z + p.z });
  const here = () => { const run = record().run; return run && site() ? { run, mid: hereOf(run), isle: isleOf(run) } : null; };
  const told = makeTold({ getState, now, spot: (p, h) => { const o = here(); return o && onIsle(o.mid, o.isle, p, h); }, players: () => aloftNow(), sound: (name, p, rate, reach) => sound(name, p, rate, reach) });
  /** What the trial shows here: the leader's own, or what the leader says of it. */
  const shown = (): Going | null => { const h = here(); return trial ?? (h && !leadsWorld() && h.run.phase === 'trial' ? told.trial(`${h.run.id} ${h.run.at}`, h.isle) : null); };
  /** A place of the world's in the frame of the island the run is on. */
  const localOf = (p: Point): Local | null => { const h = here(); if (!h) return null; const l = kit.local(p.x, p.y, p.z); return { x: l.x - h.mid.x, h: l.h - h.mid.h, z: l.z - h.mid.z }; };
  const upThere = (p: Point) => { const l = localOf(p); return !!l && Math.hypot(l.x, l.z) < REACH_M + 14 && l.h > -CATCH_M && l.h < 46; };
  const inside = () => players().filter((p) => p.alive && !p.away && upThere(p));
  /** Whoever is on the island, in its own frame. */
  const aloftNow = () => inside().map((p) => { const l = localOf(p)!; return { ...l, id: p.id as number, self: p.id === me().id }; });
  const frail = () => leastHealth(getState(), inside());
  const mine = () => kit.mine() as Mob[];
  const walking = () => !!part && !part.over && !!record().run;
  /** The lantern at the edge of the village, over the ground that is there. */
  const post = (): Point | null => { const s = site(); if (!s) return null; const y = getState().getMobFloor?.(s.post.x, s.post.z, 70); return { x: s.post.x, y: Number.isFinite(y) ? (y as number) : surfaceBlockAt(s.post.x, s.post.z).surfaceY + 1, z: s.post.z }; };
  const sound = (name: VoiceName, p: Point, rate = 1, reach = 60) => getState().playSpatialSound?.(name, [p.x, p.y, p.z], rate, reach);

  // A PLAYER'S PART
  const setPowers = () => setState({ riftPowers: part && !part.over ? lawful(lawsOf(part.day), powersOf(part.boons), record().run?.phase === 'trial') : null });
  const laws = makeLawsHere({
    now, getState, foes: mine, sound,
    feet: () => inside().map((p) => ({ x: p.x, y: p.y - FEET_M, z: p.z })), health: frail,
    ground: (p) => { const h = here(), l = localOf(p); return !!h && !!l && groundAt(h.isle, l.x, l.z) !== null; },
    rises: (e, p, health) => { const h = here(); return h && world(h.run).raise(e.type, p, health); },
  });
  /** The laws of the road the player is on, or of the one that the lantern at the gate goes up to. */
  const next = () => nextRoad(record(), today()), under = () => lawsOf(record().run?.day ?? next());
  /** Whether this player has lit that lantern of the day's own road before: then it pays a little, and nothing that comes once (rules.ts AGAIN). */
  const again = (run: Pick<Run, 'day' | 'at'>) => { const p = getState().roadPaid; return !flightOf(run.day) && p?.day === dayOf(run.day) && (p.far ?? p.lit) > lampNo(run); };
  /** Whether the lord of that road gives them no relic: on another flight, one who has had today's. Those of the day's own road each give one, however far they fly. */
  const hasRelic = (run: Pick<Run, 'day'>) => !!flightOf(run.day) && getState().roadPaid?.relic === dayOf(run.day);
  function join(run: Run) {
    request('missions.lanterns.here', { id: run.id });
    if (again(run)) { const best = getState().roadPaid?.best; getState().addNotification?.(best ? 'mission.lanterns.said.again.best' : 'mission.lanterns.said.again', 'info', { vars: { h: hoursLeft(), best: clockOf(best ?? 0) } }); }
    part = { id: run.id, day: run.day, at: run.at, lit: 0, coins: 0, crates: 0, kills: 0, boons: {}, risen: 0, over: false, since: now(), gifts: 0, crateAt: -Infinity, owes: false };
    if (!record().best && (alliesQuery.entities.length || getState().pup)) getState().addNotification?.('mission.lanterns.said.wait', 'info');
    powers.reset();
    setPowers();
    if (getState().missionCard?.id.startsWith('mission.lanterns.card')) setState({ missionCard: null }); // how the last one went lay over the first island of this one
  }
  function changedTo(before: RoadStory, after: RoadStory) {
    const a = after.run, b = before.run;
    if (after.heard && !before.heard && !after.seen) getState().addNotification?.('mission.lanterns.heard', 'quest', { holds: () => !record().seen });
    if (a && (!b || b.id !== a.id || b.at !== a.at)) { settle(); offers = []; ways = []; }
    if (a && b && a.id === b.id && b.day !== a.day && part) part.day = a.day;
    if (a && b && a.id === b.id && b.phase === 'trial' && a.phase === 'gift' && walking() && upThere(me())) won(a);
    if (a && b && a.phase !== b.phase && part) setPowers(); // the laws of the feet are for the trial
    if (a && b && a.id === b.id && a.phase !== b.phase && (a.phase === 'ways' || a.phase === 'home')) opens(a);
    if (b && !a) { if (part && !part.over) finish('left'); part = null; offers = []; ways = []; setPowers(); }
  }
  /** Whoever goes on before they have chosen has the first of what they were offered. */
  function settle() { if (part && !part.over && part.gifts > 0 && offers.length) { part.gifts = 1; take(offers[0]!); } }
  /** The trial is over: its lantern burns, and it pays. */
  function won(run: Run) {
    const p = part!, isle = isleOf(run), s = getState(), has = hasRelic(run), before = again(run), n = lampNo(run), full = payOf(n), k = paysAt(s.dark?.step ?? 0) * (before ? AGAIN : 1), pay = { coins: Math.ceil(full.coins * k), xp: Math.ceil(full.xp * k) };
    if (p.lit > n) return;
    p.lit = n + 1; p.owes = false;
    const day = dayOf(run.day), flight = flightOf(run.day), had = s.roadPaid?.day === day ? s.roadPaid : null;
    const most = Math.max(s.roadPaid?.most ?? 0, n + 1), places = relicPlaces(s).length;
    setState({ roadPaid: before || flight ? { day: 0, lit: 0, ...s.roadPaid, most } : { ...had, day, lit: Math.min(LAST + 1, n + 1), ...(n > LAST && { far: n + 1 }), most } });
    if (relicPlaces(getState()).length > places) s.addNotification?.(`mission.lanterns.said.${RELIC_PLACES[places] as 'relic2' | 'relic3'}`, 'reward');
    if (n === LAST) { const secs = secsOf(p), paid = getState().roadPaid!; if (paid.day === day) setState({ roadPaid: { ...paid, best: Math.min(secs, paid.best ?? Infinity) } }); }
    p.coins += pay.coins;
    kit.pay(pay);
    const lamp = onIsle(hereOf(run), isle, { x: 0, z: -10 });
    if (isle.prize === 'coins' && !before) { const more = 20 + 12 * n; p.coins += more; kit.pay({ coins: more }); }
    if ((isle.prize === 'crate' || run.at === LAST) && !before) crateFor(run, !has);
    if (s.flasks < FLASK.most) setState({ flasks: s.flasks + 1 }); // a lit fire, as any other
    s.healPlayer(isle.prize === 'heart' ? s.maxHealth : Math.round(s.maxHealth * (0.2 + 0.15 * held(p.boons, 'feast'))));
    if (isle.prize === 'heart' && held(p.boons, 'hide') < BOONS.hide.max) { p.boons = { ...p.boons, hide: held(p.boons, 'hide') + 1 }; setPowers(); } // so that it is worth something to whoever was not hurt
    p.gifts = run.at === LAST ? (before || has ? 0 : 1) : (isle.prize === 'power' ? 2 : 1) + (under().includes('gifts') ? 1 : 0);
    if (run.at === LAST && p.gifts) setState({ roadPaid: { ...getState().roadPaid!, relic: day } });
    if (!p.gifts) { if (before) chosen(); else p.owes = true; }
    sound('missionWon', lamp, run.at === LAST ? 0.9 : 1.2);
    for (const e of [...lootDropsQuery.entities, ...xpOrbsQuery.entities]) if (upThere(e.position)) e.called = true;
    offeredAt = now() + BREATH_MS; // the stones rise a breath later (frame)
    keeps = run.at === LAST;
  }
  const secsOf = (p: Part) => Math.max(1, Math.round((now() - p.since) / 1000));
  /** A place `ahead` metres before the player's eyes, on the island's level ground, or toward its middle when that would be over its edge. */
  function before(ahead: number) {
    const l = localOf(me())!, e = getState().gameCamera?.matrixWorld.elements, w = e ? kit.localDir({ x: -e[8], y: 0, z: -e[10] }) : { x: 0, z: -1 }, long = Math.hypot(w.x, w.z) || 1;
    let dx = w.x / long, dz = w.z / long;
    if (Math.hypot(l.x + dx * (ahead + 1), l.z + dz * (ahead + 1)) > FLAT_M + 1) { const n = Math.hypot(l.x, l.z) || 1; dx = -l.x / n; dz = -l.z / n; }
    return { l, dx, dz };
  }
  /** A crate comes down before their feet, to be broken open there and then: it stood behind two of two once, who looked for it among the grass. What else the lantern
   *  gives waits for it. Whoever leaves it standing finds it in the bag (night/spoils.ts). */
  function crateFor(run: Run, whole: boolean) {
    const p = part!, { l, ...w } = before(4), dx = w.dx - w.dz * 0.3, dz = w.dz + w.dx * 0.3, at = onIsle(hereOf(run), isleOf(run), { x: l.x + dx * 2.2, z: l.z + dz * 2.2 }, 2.4), to = onIsle(hereOf(run), isleOf(run), { x: l.x + dx * 5, z: l.z + dz * 5 }); // a little to the right: the hero stands left of the middle of the picture
    p.crates += 1; p.crateAt = now();
    GameMethods.dropCrate?.([at.x, at.y, at.z], 0.9, run.at === LAST ? 'lord' : 'oak', { away: { x: to.x - at.x, z: to.z - at.z }, least: run.at === LAST && whole && !openRelics(getState()).length ? 'legendary' : leastOf(run) }); // whoever has every relic is not paid in small change
    getState().addNotification?.('mission.lanterns.said.crate', 'reward');
  }
  /** One of theirs still stands there, or what was in it is just being shown. */
  const crateWaits = () => { const t = now() - part!.crateAt; return t < CRATE_MOST_MS && (t < 2600 || cratesQuery.entities.some((c) => c.of === undefined && upThere(c.position) && (c.strike?.burstAt === undefined || c.age - c.strike.burstAt < 2.2)) || isTouchDevice() && useCratesWon.getState().all.length > 0); }; // a phone has one place for a card
  /** Three to choose from, in an arc before the player. On the last island each is a relic for good. */
  function offer() {
    const p = part!, h = here();
    if (!h) return;
    const ids = keeps ? relicsFor(getState()) : offerThree(p.boons, h.run.at === LAST - 1 ? ALONE : []), { l, dx, dz } = before(6), tall = ((getState().gameCamera as { aspect?: number } | null)?.aspect ?? 2) < 1;
    offeredAt = now();
    offers = ids.map((boon, i) => {
      const side = (i - (ids.length - 1) / 2) * (tall ? 2.05 : 2.7), ahead = (tall ? 7.2 : 4.9) - Math.abs(side) * 0.24;
      return { id: boon, ...(keeps && { relic: RELIC_OF[boon] }), ...onIsle(h.mid, h.isle, { x: l.x + dx * ahead - dz * side, z: l.z + dz * ahead + dx * side }), taking: 0 };
    });
    if (!offers.length) { p.gifts = 0; chosen(); }
  }
  function take(o: Offer) {
    const p = part;
    if (!p || !offers.includes(o)) return;
    offers = [];
    if (keeps) GameMethods.takeRelic?.(RELIC_OF[o.id]!);
    else {
      p.boons = { ...p.boons, [o.id]: held(p.boons, o.id) + 1 };
      if (o.id === 'feast') getState().healPlayer(getState().maxHealth);
      setPowers();
      powers.took(o.id);
    }
    show('nova', 700, { x: o.x, y: o.y + 0.2, z: o.z, r: 5 });
    sound('powerTaken', { x: o.x, y: o.y + 1, z: o.z });
    p.gifts -= 1;
    if (p.gifts > 0) offeredAt = now() + 500; else chosen();
  }
  /** Nothing is left to choose. */
  function chosen() { request('missions.lanterns.ready'); }
  /** The lanterns that wait: one for each way on; past the lord the one home, and one to five islands more. */
  function opens(run: Run) {
    const mid = hereOf(run), isle = isleOf(run), on = roadOf(run.day).steps[run.at + 1] ?? [];
    ways = run.phase === 'home' ? [{ ...onIsle(mid, isle, wayAt(0, true)), side: 0, isle: null, home: true }, ...(legsOf(run.day) < 9 ? [{ ...onIsle(mid, isle, wayAt(1, true)), side: 1, isle: null, home: false, on: true }] : [])]
      : on.map((next, side) => ({ ...onIsle(mid, isle, wayAt(side, on.length > 1)), side, isle: next, home: false, paid: again({ day: run.day, at: run.at + 1 }), known: next.prize === 'home' && (hasRelic(run) || !openRelics(getState()).length) }));
    waysAt = now();
    if (ways[0]) sound('riftRise', ways[0], 1.3, 40);
  }

  /** The road is over for this player, whichever way: what they carry home, said once. */
  function finish(way: 'fell' | 'left') {
    const p = part;
    if (!p || p.over) return;
    if (keeps && way !== 'fell') settle();
    if (p.over) return;
    p.over = true; p.gifts = 0;
    offers = [];
    setPowers();
    const paid = getState().roadPaid, card = p.lit > LAST + 1 ? 'far' : p.lit > LAST ? 'whole' : flightOf(p.day) ? 'other' : way;
    if (p.lit || way !== 'left') setState({ missionCard: { id: `mission.lanterns.card.${card}`, at: now(), vars: { n: p.lit, coins: p.coins, crates: p.crates, kills: p.kills, time: clockOf(secsOf(p)), best: clockOf((paid?.day === dayOf(p.day) && paid.best) || secsOf(p)), most: Math.max(p.lit, record().best), h: hoursLeft() } } });
  }

  /** The lantern takes the player's hand, and off it goes. */
  function board(to: Point, lands: Ride['lands'], on = false) {
    const p = me(), from = { x: p.x, y: p.y - EYE_HEIGHT_M, z: p.z };
    settle();
    if (riding()) dismount();
    getState().exitBeastForm?.();
    const end = { ...to, y: to.y + BODY_M + 0.05 }, home = lands === 'home', { run } = record(), first = run && frameOf(run.day, 0, 0), far = Math.hypot(to.x - from.x, to.z - from.z, (to.y - from.y) * 0.7);
    ride = { from, to: end, at: now(), ms: Math.max(1800, (far / (on ? ONWARD_MPS : home ? HOMEWARD_MPS : CARRIES_MPS)) * 1000), lands, ...(home && first && { over: homeward(from, end, kit.world({ ...first })) }), ...(on && { over: onward(from, end) }) };
    ways = []; offers = [];
    sound('riftRise', from, 1.15);
  }
  function carried({ world, body, camera, dt }: Stage) {
    if (!body) return;
    const place = (p: Point) => { placeBody(world as never, body as never, p); leaveTravel(); };
    if (thrown) {
      const at = post();
      thrown = false;
      if (at) place({ x: at.x, y: at.y + BODY_M, z: at.z + 2.5 });
      landedAt = now();
      return;
    }
    if (!ride) return;
    const k = Math.min(1, (now() - ride.at) / ride.ms), e = k * k * (3 - 2 * k), { from, to } = ride;
    // Up first, then over, then down.
    const rise = Math.sin(Math.PI * Math.min(1, k)) * OVER_M;
    place(ride.over ? homewardAt(from, to, ride.over, k) : { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * Math.min(1, e * 1.25) + rise + Math.sin(k * 9) * 0.25, z: from.z + (to.z - from.z) * e });
    // They are turned to where it goes, once, and may look about after that. One that flies on comes to the first island from behind, and turns them to its lamp and
    // to who waits there.
    const down = k > 0.7 && !!ride.over && ride.lands === 'isle' && here();
    if ((k < 0.4 || down) && camera.rotation.order === 'YXZ') {
      const goal = down ? kit.world({ ...down.mid, x: down.mid.x + LAMP_AT.x, z: down.mid.z + LAMP_AT.z }) : to, off = Math.atan2(-(goal.x - (down ? to : from).x), -(goal.z - (down ? to : from).z)) - camera.rotation.y, by = Math.min(1, dt * 2.6);
      camera.rotation.y += Math.atan2(Math.sin(off), Math.cos(off)) * by;
      camera.rotation.x += (0.02 - camera.rotation.x) * by;
    }
    if (k < 1) return;
    const { lands } = ride;
    ride = null;
    cameAt = landedAt = now();
    sound('riftLand', to);
    if (lands === 'home') { if (part && !part.over) finish('left'); leftRun = part?.id ?? 0; part = null; setPowers(); return; }
    // Whose lantern was slow, or came late, lands on an island whose trial the others have ended: it is theirs too.
    const { run } = record();
    if (run && run.phase !== 'trial' && walking() && part!.at === run.at) won(run);
  }

  // THE LEADER'S
  onAct('missions.lanterns.here', (a, by) => { if (record().run?.id === a?.id) joined.add(by.id); });
  onAct('missions.lanterns.ring', (a, by) => { if (record().run?.phase === 'trial' && upThere(by) && Number.isInteger(a?.i)) trial?.ring?.(a!.i as number); });
  onAct('missions.lanterns.ready', (_a, by) => { if (record().run?.phase === 'gift') ready.add(by.id); });
  onAct('missions.lanterns.wake', () => { if (!record().run && site()) { clearAway(); ask('begin', { id: Math.max(1, Math.round(Date.now() / 1000)), day: next() }); } });
  onAct('missions.lanterns.go', (a, by) => { const phase = record().run?.phase; if (!upThere(by)) return; if (phase === 'ways') ask('go', a?.side === 1 ? 1 : 0); else if (phase === 'home') ask('on'); });
  function clearAway() { trial?.stop?.(); trial = null; laws.clear(); trialOf = ''; endedAt = emptyAt = giftAt = 0; joined.clear(); ready.clear(); told.say(null); }
  const might = () => metAs(getState(), inside());
  /** What a trial may do to its island (trials.ts). */
  function world(run: Run) {
    const mid = hereOf(run), isle = isleOf(run), at = run.at, ruled = foesUnder(lawsOf(run.day)), deep = depthOf(getState().dark);
    return {
      isle, at, legs: legsOf(run.day), many: ruled.many, day: run.day, now, getState,
      players: aloftNow, health: frail,
      spot: (p: { x: number; z: number }, h = 0) => onIsle(mid, isle, p, h),
      local: (p: Point) => localOf(p)!,
      up: mine,
      sound, remove: deps.remove,
      bolt: (p: Point, then?: () => void) => laws.marks(p, BOLT, true, then),
      sky(p: Point) { lightning({ x: p.x, y: p.y + 26, z: p.z }, p, 2, 340); sound('zap', p, 0.8, 70); },
      /** One of the island's, out of its ground, away from everyone. */
      send(type: string, more: Partial<Mob> = {}, k = 1) {
        const kind = MOB_TYPES[type] ?? MOB_TYPES.zombie!, s = strengthOf(farOf(run), might().hit, might().hold, legsOf(run.day)), all = inside().map((p) => localOf(p)!);
        let spot = { x: 0, z: 0 }, best = -1;
        for (let i = 0; i < 10; i++) {
          const a = Math.random() * Math.PI * 2, d = 6 + Math.random() * 8, q = { x: Math.sin(a) * d, z: Math.cos(a) * d }, off = Math.min(12, ...all.map((p) => Math.hypot(p.x - q.x, p.z - q.z)));
          if (off > best) { best = off; spot = q; }
        }
        const rank = more.elite ? ELITE_RANKS[more.elite] : { hp: 1, damage: 1 }, health = Math.min(60000, Math.round(kind.health * rank.hp * 0.7 * s.health * k * ruled.health * deep.tough));
        const w = onIsle(mid, isle, spot);
        return kit.place(MOB_TYPES[type] ? type : 'zombie', { x: mid.x + spot.x, z: mid.z + spot.z, h: mid.h + (groundAt(isle, spot.x, spot.z) ?? 0) }, {
          health, maxHealth: health, damage: Math.min(500, Math.round(kind.damage * rank.damage * s.damage * ruled.damage * deep.fierce)), speed: kind.speed * ruled.speed, ...(ruled.size !== 1 && { missionSize: sizeOf(ruled.size, kind.bodySize?.[1] ?? 1.8) }), passive: false, isAggro: true, missionFloor: w.y, ...more,
        } as Partial<Mob>);
      },
      /** One that fell gets up again where it lay. */
      raise(type: string, p: Point, health: number) {
        const l = kit.local(p.x, p.y, p.z), kind = MOB_TYPES[type] ?? MOB_TYPES.zombie!, s = strengthOf(farOf(run), might().hit, might().hold, legsOf(run.day));
        return kit.place(type, l, { health, maxHealth: health, damage: Math.round(kind.damage * s.damage * ruled.damage * deep.fierce), speed: kind.speed * ruled.speed, passive: false, isAggro: true, missionFloor: p.y, missionSize: sizeOf(ruled.size * 0.85, kind.bodySize?.[1] ?? 1.8), staggerUntil: now() + 700 } as Partial<Mob>);
      },
      /** The great one of a duel. */
      great(type: string) {
        const b = Object.values(BODIES).find((o) => o.type === type) ?? BODIES.moss_brute;
        return this.send(b.type, { great: 'rift', missionBoss: true, missionSize: b.size * 0.92 * Math.sqrt(ruled.size), missionStandoff: b.stands, missionReach: b.stands + 0.4 } as Partial<Mob>, 6.5 * b.heft * (MOB_TYPES.zombie!.health / MOB_TYPES[b.type]!.health));
      },
      /** The lord at the road's end: one of the nights' own (night/lords). */
      lord() {
        const { lord } = roadOf(run.day), b = BODIES[lord.type], s = lordStrength(lord, might()), on = strengthOf(3.2 * legsOf(run.day), 1, 1, legsOf(run.day)), full = Math.round(s.health * 0.85 * deep.lordTough * on.health);
        return this.send(b.type, {
          missionLord: lord.natures.join(','), missionBoss: true, missionSize: b.size * Math.sqrt(ruled.size), missionStandoff: b.stands, missionReach: b.stands + 0.5, nameKey: 'mission.lord', missionPart: 1, missionOpen: false, missionBrittle: false, missionStolen: '', missionFed: 0,
          missionGone: '', missionHidden: false, missionSleeps: false, missionLamps: 0, missionDrinks: false, missionThirst: false, missionUp: false, missionSips: 0, missionTossed: 0, missionHalves: 0, missionBumped: false, missionLost: false,
          health: full, maxHealth: full, missionFull: full, damage: Math.round(s.damage * Math.sqrt(ruled.damage) * deep.lordFierce * (on.damage / 1.2)), staggerUntil: now() + 1600,
        } as Partial<Mob>);
      },
    };
  }
  function lead() {
    const run = record().run, t = now();
    if (!run) { if (trial) clearAway(); if (mine().length) kit.sweep(() => true); return; }
    const all = inside();
    if (all.length || ride) emptyAt = 0;
    else if (!emptyAt) emptyAt = t;
    else if (t - emptyAt > (run.phase === 'trial' && trialOf !== `${run.id} ${run.at}` ? COMING_MS : EMPTY_MS)) { clearAway(); kit.sweep(() => true); ask('end'); return; }
    if (run.phase === 'trial') {
      const key = `${run.id} ${run.at}`;
      if (trialOf !== key && !all.some((p) => { const l = localOf(p)!; return l.h < STANDS_M && !(ride && p.id === me().id); })) return; // still on their way: nothing begins before somebody stands there
      if (trialOf !== key) { trialOf = key; endedAt = giftAt = 0; ready.clear(); trial = TRIALS[isleOf(run).trial](world(run)); }
      const kind = isleOf(run).trial;
      laws.tick(lawsOf(run.day), !endedAt && kind !== 'song' && kind !== 'bells'); // no lightning on those who listen, and the bells have their own
      const waits = laws.owed() && (kind === 'crowd' || kind === 'duel');
      if (!endedAt && trial!.tick() && !waits) { endedAt = t; trial!.stop?.(); laws.clear(); }
      if (inSession()) told.say(trial, key);
      if (endedAt && t - endedAt > 700) { endedAt = 0; kit.sweep(() => true); ask('lit', run.at); }
      return;
    }
    if (mine().length) kit.sweep(() => true);
    if (run.phase === 'gift') { trial = null; told.say(null); giftAt ||= t; if (all.length && (t - giftAt > CHOOSE_MOST_MS || all.every((p) => ready.has(p.id) || !joined.has(p.id)))) { if (!endedAt) endedAt = t; else if (t - endedAt > 900) { endedAt = 0; ask('open', run.at); } } return; }
  }
  /** What of a trial goes on between two looks: every frame, and out of sight, where there is none, by the page's own beat. A friend may be up there. */
  function goesOn(dt: number) { if (here()?.run.phase !== 'trial') return; trial?.frame?.(dt); laws.land(); laws.hurt(under()); }
  whileAway.add((dt) => goesOn(Math.min(dt, 0.25)));
  /** Who is over nothing falls, and whoever threw them there has the kill. A great one climbs back up; and what is left from an island before is gone. */
  function dropThrown() {
    const h = here();
    if (!h) return;
    for (const e of mine()) {
      const l = localOf(e.position)!;
      if (e.remote || e.isStatic || (groundAt(h.isle, l.x, l.z) !== null && l.h > -3)) continue;
      if (Math.hypot(l.x, l.z) > REACH_M + 14) { deps.remove(e); continue; }
      if (!e.missionBoss) { GameMethods.damageMob?.(e.id, Math.ceil(e.health) + 1, 'physical', 'player-dot'); continue; }
      const back = onIsle(h.mid, h.isle, { x: l.x * 0.4, z: l.z * 0.4 }, 0.5);
      e.position.set(back.x, back.y, back.z); e.snapSync = true; e.staggerUntil = now() + 1200;
      sound('riftLand', back, 0.8);
    }
  }


  on(EVENTS.mobKill, (_type, _at, source, e) => {
    if (e?.mission !== id) return;
    if (leadsWorld() && record().run?.phase === 'trial') { laws.fell(under(), e); const at = localOf(e.position); if (at) trial?.fell?.(at); }
    if (!walking() || (source !== 'player' && source !== 'player-dot')) return;
    part!.kills += 1;
    const coins = laws.killed(under(), again(record().run!));
    if (coins) { part!.coins += coins; getState().addCoins(coins); sound('coin', e.position, 1.2, 20); }
    powers.killed(part!.boons, e);
  });
  const blowLanded = GameMethods.blowLanded;
  GameMethods.blowLanded = (e: Mob) => { blowLanded?.(e); if (walking()) { powers.blow(part!.boons, e); } };

  const nearest = <T extends Point>(list: readonly T[], reach: number): T | null => {
    const p = me(); let best: T | null = null, off = reach;
    for (const o of list) { const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < off) { off = d; best = o; } }
    return best;
  };
  /** What stands before the player, of those that are chosen with a blow or a look. */
  const aimed = <T extends Point>(list: readonly T[], at: Point, dir: Point, reach: number): T | null => {
    const flat = Math.hypot(dir.x, dir.z) || 1; let best: T | null = null, off = 0.86;
    for (const o of list) { const dx = o.x - at.x, dz = o.z - at.z, d = Math.hypot(dx, dz), facing = (dx * dir.x + dz * dir.z) / ((d || 1) * flat); if (d < reach && facing > off) { off = facing; best = o; } }
    return best;
  };
  /** How far to the right of the picture's middle something stands, in steps of 15 degrees; null for what is in the picture, or nowhere. */
  const turnTo = (to?: Point | null): number | null => {
    const e = getState().gameCamera?.matrixWorld.elements, p = me();
    if (!to || !e) return null;
    const a = Math.atan2(to.x - p.x, -(to.z - p.z)) - Math.atan2(-e[8]!, e[10]!), off = Math.round((Math.atan2(Math.sin(a), Math.cos(a)) * 12) / Math.PI) * 15;
    return Math.abs(off) < 45 ? null : off;
  };
  /** The power's stone they look at, from as far off as its words are read: the one that the key takes. */
  const looked = () => { const e = offers.length ? getState().gameCamera?.matrixWorld.elements : null; return e ? aimed(offers, me(), { x: -e[8]!, y: 0, z: -e[10]! }, 9) : null; };
  const risen = () => now() - offeredAt > RISEN_MS;
  const go = (w: Way) => { if (w.home) { const at = post(); if (at) board({ ...at, z: at.z + 2 }, 'home'); } else if (ways.includes(w)) request('missions.lanterns.go', { side: w.side }); };
  /** The small lantern by the landing place that leads back to the village, on every island and at any time. */
  const back = (): Way | null => { const h = here(); return h && h.run.phase !== 'home' ? { ...onIsle(h.mid, h.isle, { x: -4, z: LANDS_AT.z + 2 }), side: 0, isle: null, home: true } : null; };
  /** Not before the first night is behind them, nor while the fire is under attack: it would carry them off from both. */
  const open = () => { const s = getState(); return !s.coach && settled(s) && !(s.siege && !s.siege.broken); };
  const atPost = () => { const p = post(), m = me(); return !!p && !record().run && open() && Math.hypot(p.x - m.x, p.z - m.z) < 3.4 && Math.abs(m.y - p.y) < 5; };

  return {
    id, site, record, ask, changed: kit.changed,
    aside: true as const,
    wake: 9, slings: () => !!ride,
    claims: () => !!ride || (!!record().run && upThere(me())),
    inside: upThere,
    /** Its lantern at the gate is no ground of a mission: the village is round it. */
    middle: () => { const s = site(); return s && (atPost() || (record().run && upThere(me()))) ? { x: s.post.x, z: s.post.z } : null; },
    post, day: today,
    /** Every island of the road that hangs in the sky: where, and whether its lantern burns. */
    isles(): readonly Hung[] {
      const s = site(), r = record(), day = r.run?.day ?? hangs(r, today());
      if (!s) return [];
      if (hung && hung.r === r && hung.s === s && hung.day === day) return hung.list;
      const list = roadOf(day).steps.flatMap((step, at) => step.map((isle, side) => {
        const taken = r.run && r.run.at >= at ? (r.run.at > at || r.run.side === side || step.length < 2) : null;
        return { isle, at, side, key: `${day} ${at} ${side}`, mid: frameOf(day, at, side), here: !!r.run && r.run.at === at && (step.length < 2 || r.run.side === side), next: !!r.run && r.run.at + 1 === at, lit: r.run ? r.run.at > at && !!taken || (r.run.at === at && r.run.phase !== 'trial' && !!taken) : r.day === day && r.lit > at };
      }));
      hung = { r, s, day, list };
      return list;
    },
    offers: () => offers as readonly Offer[], keeps: () => keeps, looked,
    ways: () => ways as readonly Way[], waysAt: () => waysAt, back,
    /** Where the four stones that sing stand, on the island that has them. */
    stones: (): readonly Point[] => { const h = here(); return h?.isle.trial === 'song' ? Array.from({ length: SONG.stones }, (_, i) => onIsle(h.mid, h.isle, singerAt(i, SONG.stones))) : []; },
    /** And the bells. */
    bells: (): readonly Point[] => { const h = here(); return h?.isle.trial === 'bells' ? Array.from({ length: BELLS.many }, (_, i) => onIsle(h.mid, h.isle, bellAt(i))) : []; },
    ride: () => ride, flashAt: () => flashAt,
    rings: (): readonly Ring[] => shown()?.rings?.() ?? [],
    trial: shown,
    /** For the Rift's own stones (rift/scene.tsx Powers): how much of each is held. */
    boons: () => part?.boons ?? null,
    view() {
      const h = here();
      if (!h || !part || part.over || !upThere(me())) return null;
      const seen = looked();
      return { laws: under(), fresh: part.lit <= lampNo(h.run) && h.run.at === 0 && h.run.phase === 'trial' && (!!ride || now() - cameAt < LAWS_READ_MS), n: lampNo(h.run), crate: (part.gifts > 0 || part.owes) && !offers.length && crateWaits() && now() - part.crateAt > 900, at: h.run.at, phase: h.run.phase, isle: h.isle, boons: part.boons, offers: offers.map((o) => o.id), keeps, seen: seen && { id: seen.id, relic: seen.relic ?? null }, told: (shown()?.view() ?? null) as TrialView | null, turn: h.isle.trial === 'thief' && h.run.phase === 'trial' ? turnTo(mine().find((e) => e.isStatic)?.position) : null };
    },
    /** What the screen says by the lantern at the gate. */
    gate() {
      if (!atPost()) return null;
      const { roadPaid, dark } = getState(), step = dark?.step ?? 0, mine = roadPaid?.day === today() ? roadPaid : null;
      return { laws: under(), others: !!flightOf(next()), relic: !openRelics(getState()).length ? null : roadPaid?.relic === today() ? 'tomorrow' as const : 'still' as const, step, more: Math.round((paysAt(step) - 1) * 100), best: mine?.best ? clockOf(mine.best) : null, most: Math.max(roadPaid?.most ?? 0, record().best), opens: RELIC_PLACES[relicPlaces(getState()).length] as 'relic2' | 'relic3' | undefined, hours: hoursLeft() };
    },
    /** Where the lantern waits, while it would take somebody up; `others`: not to the day's own road; `fresh`: up there is something they have not had today. */
    waits() { const p = site()?.post, r = record(), { roadPaid } = getState(); return p && r.heard && !r.run && open() ? { x: p.x, z: p.z, others: !!flightOf(next()), fresh: flightOf(next()) ? roadPaid?.relic !== today() : !(roadPaid?.day === today() && roadPaid.lit > LAST) } : null; },
    goal(): Line | null { return atPost() ? 'mission.lanterns.go.post' : null; },
    stepsAt(x: number, z: number, feet: number): number | null {
      const h = here();
      if (!h) return null;
      const l = kit.local(x, 0, z), g = groundAt(h.isle, l.x - h.mid.x, l.z - h.mid.z), y = site()!.floor + h.mid.h + (g ?? 0);
      return g === null || feet < y - 6 ? null : y;
    },
    sheds: (x: number, y: number, z: number) => { const h = here(); if (!h) return false; const l = kit.local(x + 0.5, y, z + 0.5); return Math.hypot(l.x - h.mid.x, l.z - h.mid.z) < REACH_M + 4 && Math.abs(l.h - h.mid.h) < 30 && 'road-sheds'; },
    swing(at: Vector3, dir: Vector3) {
      const o = aimed(offers, at, dir, STONE_REACH_M);
      if (o && risen()) { take(o); return true; }
      if (upThere(at) && shown()?.struck?.(localOf(at)!, kit.localDir(dir))) return true;
      const w = aimed(ways, at, dir, STONE_REACH_M);
      if (w) { go(w); return true; }
      return false;
    },
    bellAhead: (at: Vector3, dir: Vector3) => !!aimed(offers, at, dir, STONE_REACH_M) || !!aimed(ways, at, dir, STONE_REACH_M) || !!(upThere(at) && shown()?.ahead?.(localOf(at)!, kit.localDir(dir))),
    use() {
      if (ride) return false;
      if (atPost()) return request('missions.lanterns.wake');
      const o = looked() ?? nearest(offers, STONE_REACH_M + 1);
      if (o) { if (risen()) take(o); return true; }
      const w = nearest(ways, 4);
      if (w) { go(w); return true; }
      const at = upThere(me()) ? localOf(me()) : null, b = back();
      // By the lantern home the key does what the button says there (offer): a star still far off is no reason to stay.
      if (b && nearest([b], 2.6) && !(at && shown()?.usable?.(at))) { go(b); return true; }
      return !!at && (!!shown()?.used?.(at) || !!shown()?.king); // between two stars there is nobody else to talk to either
    },
    offer(): Line | null {
      if (ride) return null;
      if (atPost()) return flightOf(next()) ? 'act.lanterns.others' : getState().roadPaid?.day === today() ? 'act.lanterns.again' : 'act.lanterns';
      if (looked() ?? nearest(offers, STONE_REACH_M + 1)) return 'act.riftPower';
      const w = nearest(ways, 4);
      if (w) return w.home ? 'act.lanterns.home' : w.on ? 'act.lanterns.on' : 'act.lanterns.go';
      const asks = upThere(me()) && shown()?.usable?.(localOf(me())!);
      if (asks) return asks;
      const b = back();
      return b && nearest([b], 2.6) ? 'act.lanterns.home' : null;
    },
    /** The blow that would fell them: once for each second wind they hold it is a rising, and then the end of their road. */
    catches(key: string) {
      if (!site() || !walking() || !upThere(me())) return false;
      const s = getState(), p = part!;
      flashAt = now();
      if (p.risen < held(p.boons, 'phoenix')) {
        p.risen += 1;
        setState({ playerHealth: Math.round(s.maxHealth * 0.5), _spawnTime: Date.now() - 3000 });
        powers.rise(me());
        s.addNotification?.('mission.rift.said.phoenix', 'reward');
        return true;
      }
      setState({ playerHealth: Math.round(s.maxHealth * 0.6), _spawnTime: Date.now(), beastCharging: false });
      s.exitBeastForm?.();
      const by = strikerOf(key);
      if (by) s.addNotification?.('overlay.fellBy', 'warning', { vars: { who: entityName(say, by) } });
      GameMethods.powers?.rest();
      finish('fell');
      thrown = true;
      s.playSpatialSound?.('riftFall', [me().x, me().y, me().z], 1, 60);
      return true;
    },

    tick() {
      if (!site()) return;
      const s = getState(), r = record(), run = r.run;
      if (!r.heard && leadsWorld() && s.isDay !== false && open() && s.gameStarted) ask('heard');
      aloft.lord = run?.phase === 'trial' && run.at === LAST ? roadOf(run.day).lord : aloft.lord;
      if (!run) leftRun = 0;
      if (run && !thrown && s.isAlive !== false) {
        // Whoever stands by the post as a run begins goes up with it, and whoever is on the road when it moves on moves with it.
        const m = me(), p = post();
        const off = p ? Math.hypot(p.x - m.x, p.z - m.z) : Infinity;
        if (off > 9 && !ride && !part) leftRun = 0;
        // Only from the first road's first island: whoever joined later would be paid for lanterns they never lit.
        if ((!part || part.id !== run.id) && run.id !== leftRun && !ride && off < 6 && run.at === 0 && !legsOf(run.day) && run.phase === 'trial' && now() - landedAt > 1500) { join(run); board(onIsle(hereOf(run), isleOf(run), LANDS_AT), 'isle'); }
        else if (part && !part.over && part.at !== run.at && !ride) { board(onIsle(hereOf(run), isleOf(run), LANDS_AT), 'isle', run.at === 0); part.at = run.at; }
      }
      if (leadsWorld()) lead();
    },
    /** Every drawn frame, before anything else in it has looked at where the player is. */
    frame(stage: Stage) {
      if (!site()) return;
      carried(stage);
      const h = here(), p = me();
      islebackDark.share += ((h ? 0 : 1) - islebackDark.share) * Math.min(1, stage.dt * 1.5);
      if (!h) return;
      dropThrown();
      if (leadsWorld()) goesOn(stage.dt); else shown()?.frame?.(stage.dt); // what the leader told a friend's page is heard and flies on there
      if (ride || !part) return;
      const l = localOf(p)!;
      // Off its edge: the wind has them, and sets them down again. Once all is lit it lets them fly home, and whoever's road is over is home already. Nor is anybody off the next
      // island who has just taken hold of the lantern to it: one that hangs higher cost them an eighth of their health before they had set out.
      if (h.run.phase !== 'home' && part.at === h.run.at && !part.over && !thrown && l.h - FEET_M < -CATCH_M + 3 && Math.hypot(l.x, l.z) < 90 && stage.body && now() - landedAt > 400) {
        const s = getState(), over = onIsle(h.mid, h.isle, { x: l.x * 0.35, z: l.z * 0.35 }, BODY_M + 0.4);
        placeBody(stage.world as never, stage.body as never, over); leaveTravel();
        landedAt = now();
        if (now() - cameAt > SET_DOWN_MS) {
          setState({ playerHealth: Math.max(1, Math.round(s.playerHealth - s.maxHealth * CATCH_COSTS)) });
          s.addNotification?.('mission.lanterns.said.caught', 'info');
        }
        sound('riftLand', over, 1.2);
        return;
      }
      if (h.run.phase === 'trial' && !part.over) powers.step(part.boons, p);
      const lost = laws.wounds(under(), part.over ? 0 : part.coins);
      if (lost) { part.coins -= lost; getState().spendCoins(lost); getState().triggerGPUSparks?.({ x: p.x, y: p.y - 0.4, z: p.z }, '#FFD24A', 14); sound('coin', p, 0.8, 20); }
      if (h.run.phase !== 'trial' && !part.over && now() > offeredAt && !crateWaits()) { if (part.owes) { part.owes = false; chosen(); } else if (part.gifts > 0 && !offers.length) offer(); }
      if (now() - waysAt > 900) { const w = nearest(ways, TAKES_M); if (w) go(w); }
    },
    away() {},
    reset() {
      // A world saved in the middle of a road opens with none, and its islands are no ground any more: whoever was up there stands by the lantern at the gate.
      const at = getState().resumeSpawn, s = site();
      if (s && at && record().run && upThere(at)) {
        setState({ resumeSpawn: { x: s.post.x, y: surfaceBlockAt(s.post.x, s.post.z).groundY + 2, z: s.post.z + 2.5 } });
        if (!flightOf(record().run!.day)) getState().addNotification?.('mission.lanterns.said.back', 'info');
      }
      clearAway(); part = null; offers = []; ways = []; ride = null; thrown = false; powers.reset();
      if (site()) setPowers();
      kit.reset();
      if (leadsWorld() && record().run) ask('end');
    },
  };
}

const openRelics = (s: GameState) => (Object.entries(RELIC_OF) as [BoonId, RelicName][]).filter(([, n]) => tiersOf(s, n) < RELIC_MAX_TIER);
/** Three of them: those the player has not got first, and none that can grow no more. */
function relicsFor(s: GameState): BoonId[] {
  const has = (n: RelicName) => ownsRelic(s, n), open = openRelics(s).sort(([, a], [, b]) => Number(has(a)) - Number(has(b)) || Math.random() - 0.5);
  return open.slice(0, 3).map(([b]) => b);
}
