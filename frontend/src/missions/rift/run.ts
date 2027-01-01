// run.ts — the Ember Rift in the running game: the beam that carries players up to the island and down again, the waves, the
// three powers offered after each, and the end of a run, which is never a death. The world's leader keeps the waves
// (.claude/rules/coop.md); each browser keeps its own player's part: their powers, what they won, and their fall.
//
// Nobody is held here. Stepping off the edge, into the beam, or closing the page ends a player's run with everything they won
// already in their bag: each wave pays as it falls.
import type { RelicName } from '../../game/relics.ts';
import { missionRuns } from '../live.ts';
import type { Camera, Vector3 } from 'three';
import { EVENTS, on } from '../../game/eventBus.ts';
import { CRATE, owePrize, type Prize } from '../../game/crates.ts';
import { ELITE_RANKS } from '../../game/eliteRank.js';
import { MOB_TYPES } from '../../game/mobTypes.ts';
import { dress } from '../../game/traits.ts';
import { placeBody } from '../../game/kinematicMove.js';
import { EYE_HEIGHT_M } from '../../combat/swingOrigin.js';
import { lootDropsQuery, xpOrbsQuery } from '../../ecs/world.ts';
import { GameMethods } from '../../GameMethods.ts';
import { pickRelic } from '../../arms/relicPowers.ts';
import { show } from '../../arms/armsWorld.ts';
import type { Mob } from '../../ecs/entity.ts';
import type { GameState } from '../../store/gameState.ts';
import type { VoiceName } from '../../audio/voiceNames.ts';
import { act as request, inSession, leadsWorld, onAct } from '../../net/role.js';
import { me, players } from '../../net/players.js';
import { dismount, riding } from '../../pets/ride.ts';
import { surfaceBlockAt } from '../../world/climate.js';
import { leaveTravel } from '../../travel/travel.ts';
import { missionKit } from '../kit.ts';
import { mended } from '../../game/story.ts';
import { metAs } from '../../night/might.ts';
import { strikerOf } from '../../fight/greatFoes.ts';
import { entityName } from '../../game/creatureName.ts';
import { t as say } from '../../i18n/i18n.ts';
import type { MissionDeps, MissionKit } from '../types.ts';
import { BEAM, edgeAt, overRock, type RiftSite } from './site.ts';
import { nextPrize, PRIZES, FRESH, crowdOf, payOf, sanitize, step, strengthOf, waveOf, wearsOf, type Foe, type RiftStory } from './rules.ts';
import { held, offerThree, type BoonId, type Boons } from './boons.ts';
import { makeRiftPowers, powersOf } from './powers.ts';

interface Xyz { x: number; y: number; z: number }
interface Local { x: number; h: number; z: number }
interface Body { translation(): Xyz }
/** What the frame hands over (scene.tsx). */
export interface Stage { camera: Camera; world: object; body: Body | null; dt: number }
/** One of the three stones a player picks from. */
export interface Offer extends Xyz { id: BoonId; /** On the Lantern Road's last island: the relic it gives for good. */ relic?: RelicName; /** How far they are in it, 0 to 1 when it is theirs. */ taking: number }
/** Where the ground is about to split. */
interface Vent extends Xyz { at: number; blown: boolean }
/** One player's part in a run. */
interface Part { id: number; wave: number; cleared: number; coins: number; crates: number; relics: number; kills: number; boons: Boons; risen: number; over: boolean; /** The world's best when they came in. */ before: number }
type Way = 'fell' | 'left';

export const VENT = Object.freeze({ r: 2.9, fuseMs: 1250, damage: 16 });
const RIDE_MS = 2300;
/** Where the beam sets a player down: on the lip above, and beside its foot below. */
const UP_Z = 21.5, DOWN_Z = BEAM.z + 5;
const BODY_M = 0.97; // the body's middle over the ground it stands on
const FEET_M = BODY_M + EYE_HEIGHT_M;
const HEART_M = 1.9, BLADE_M = 2.4, STONE_M = 1.15, STONE_REACH_M = 3.4;
/** A runner is through a stone in a sixth of a second (game/locomotion.ts), and it is theirs if it is the one they look at: whoever only brushed one, or was thrown into it, had a power
 *  they never chose. None is taken before the last of them has risen (scene.tsx Stone), so whoever runs on as the wave falls takes none unread. */
const TAKE_S = 0.09, RISEN_MS = 700;
const REST_MOST_MS = 30000, BREATH_MS = 1900, EMPTY_MS = 1600;
const WAKE_M = 48; // the beam's foot and a little round it
/** The island's own air, eye heights over its rock: up to over the highest a dragon flies (powers/form.ts), and from where nobody has only leapt off its edge. */
const SKY_M = 48, ALOFT_M = 5;

export type RiftRun = ReturnType<typeof makeRift>;

export function makeRift(deps: MissionDeps<GameState>) {
  const { getState, setState, now } = deps;
  const id = 'rift';
  const kit: MissionKit<RiftStory, RiftSite> & { near(p: { x: number; z: number }, m: number): boolean; world(p: Local): Xyz; me(): Local; sound(name: VoiceName, p: Local, rate?: number, reach?: number): void }
    = missionKit(id, { sanitize, step, fresh: FRESH, leads: ['heard', 'begin', 'clear', 'next', 'end'] }, deps, changedTo as (...records: object[]) => void);
  const { record, ask, site } = kit;
  const powers = makeRiftPowers();

  // The leader's: who is still to come this wave, who has picked, and since when nobody is there.
  let queue: Foe[] = [], sentAt = 0, restAt = 0, readyAt = 0, emptyAt = 0;
  const ready = new Set<number>();
  // This browser's player.
  let part: Part | null = null;
  let offers: Offer[] = [], offeredAt = -Infinity;
  let vents: Vent[] = [], ventAt = 0;
  let ride: { up: boolean; at: number; from: number; to: number } | null = null, landedAt = -Infinity, flashAt = -Infinity, thrown = false, offAt = 0;
  let wavedAt = -Infinity;
  const loot = new Map<string, number>();
  let tellAt = 0;
  const met = new Set<number | string>();

  const sound = (name: VoiceName, p: Local, rate = 1, reach = 60) => kit.sound(name, p, rate, reach);
  const localOf = (p: Xyz): Local => kit.local(p.x, p.y, p.z);
  /** Whether someone at eye height `p` is up there: over the rock, no more than a jump off it, or in the air round it, higher than a jump goes. */
  const upThere = (p: Xyz) => { if (!site() || !kit.near(p, 40)) return false; const l = localOf(p); return l.h > -1.5 && l.h < SKY_M && (l.h > ALOFT_M || overRock(l.x, l.z, -1.6)); };
  const inside = () => players().filter((p) => p.alive && !p.away && upThere(p));
  const mine = () => kit.mine() as Mob[];
  const fighting = () => !!part && !part.over && !!record().run;
  const resting = () => fighting() && record().run!.phase === 'rest';
  const boons = () => (fighting() ? part!.boons : null);
  /** The ground at the beam's foot: what is loaded there, or the land's own height. */
  const footY = (): number | null => {
    const w = kit.world({ x: BEAM.x, h: 0, z: DOWN_Z });
    const y = getState().getMobFloor?.(w.x, w.z, site()!.floor - 14, 0);
    return Number.isFinite(y) ? (y as number) : null;
  };

  function changedTo(before: RiftStory, after: RiftStory) {
    const a = after.run, b = before.run;
    if (after.heard && !before.heard && !after.seen) getState().addNotification?.('mission.rift.heard', 'quest');
    if (a && (!b || b.id !== a.id || b.wave !== a.wave)) { if (leadsWorld()) muster(a.wave); wavedAt = now(); offers = []; vents = []; ventAt = now() + 6000; if (upThere(me())) sound('riftOpens', { x: 0, h: 3, z: 0 }, waveOf(a.wave).boss ? 0.7 : 1); }
    if (a && b && a.id === b.id && a.phase === 'rest' && b.phase === 'fight') {
      const first = after.best > before.best, prize = first ? PRIZES.find(([w]) => w === a.wave)?.[1] ?? null : null;
      if (fighting() && upThere(me())) cleared(a.wave, first, prize);
      // The world has it once, so it is the leader's own player's too when a friend wins it without them.
      else if (prize && leadsWorld()) {
        getState().addToInventory(CRATE, 1);
        if (inSession()) getState().addNotification?.('mission.byFriend', 'quest');
        win(prize);
      }
    }
    if (b && !a) { if (part && !part.over) finish('left'); part = null; setState({ riftPowers: null }); offers = []; vents = []; }
  }

  const setPowers = () => setState({ riftPowers: part ? powersOf(part.boons) : null });
  /** This player comes into the run that is on, or back into it. */
  function join(run: { id: number; wave: number; phase: string }) {
    part = { id: run.id, wave: run.wave, cleared: 0, coins: 0, crates: 0, relics: 0, kills: 0, boons: {}, risen: 0, over: false, before: record().best };
    powers.reset();
    setPowers();
    if (run.phase === 'rest' || run.wave > 1) offer(); // whoever comes late, or back, has a power before the fight
  }

  /** The wave fell: pay this player, heal them a little, and set three powers before them. */
  function cleared(wave: number, first: boolean, prize: Prize | null) {
    const p = part!, pay = payOf(wave, first), s = getState();
    p.cleared = wave;
    p.coins += pay.coins;
    kit.pay({ xp: pay.xp, coins: pay.coins });
    if (pay.crate) { p.crates += 1; s.addToInventory(CRATE, 1); s.addNotification?.('mission.rift.said.crate', 'reward'); }
    if (prize) {
      if (!pay.crate) { p.crates += 1; s.addToInventory(CRATE, 1); }
      win(prize);
    }
    if (pay.relic) { p.relics += 1; GameMethods.takeRelic?.(pickRelic(s, Math.random())); }
    s.healPlayer(Math.round(s.maxHealth * (0.2 + 0.15 * held(p.boons, 'feast'))));
    sound('missionWon', { x: 0, h: 2, z: 0 }, 1.25);
    vents = [];
    // What lies about the ring flies in, and is told in one line once it is here.
    for (const e of [...lootDropsQuery.entities, ...xpOrbsQuery.entities]) if (kit.near(e.position, 40)) e.called = true;
    tellAt = now() + 2200;
    offer();
  }
  function win(prize: Prize) {
    setState({ crates: owePrize(getState().crates, prize) });
    getState().addNotification?.(`mission.rift.said.${prize}`, 'reward');
  }
  /** Everything the wave left, on one line. */
  function tellLoot() {
    tellAt = 0;
    if (!loot.size) return;
    const items = [...loot].map(([item, n]) => ({ key: 'rift.loot' as const, vars: { n, item } }));
    loot.clear();
    getState().addNotification?.('notice.looted', 'loot', { vars: { items }, each: true });
  }

  /** Stand three stones in an arc before the player, turned so none hangs over the edge. */
  function offer() {
    const ids = offerThree(part!.boons), at = kit.me();
    // Toward the middle from where they stand; from the middle, toward the lip.
    let dx = -at.x, dz = -at.z;
    const d = Math.hypot(dx, dz);
    if (d < 5) { dx = at.x || 0.01; dz = at.z || 1; }
    const n = Math.hypot(dx, dz) || 1;
    dx /= n; dz /= n;
    // On a phone held upright there is less of the world from side to side.
    const tall = ((getState().gameCamera as { aspect?: number } | null)?.aspect ?? 2) < 1;
    offeredAt = now();
    offers = ids.map((boon, i) => {
      const side = (i - (ids.length - 1) / 2) * (tall ? 2.05 : 2.75), ahead = (tall ? 7.6 : 5.9) - Math.abs(side) * 0.24;
      const w = kit.world({ x: at.x + dx * ahead - dz * side, h: 0, z: at.z + dz * ahead + dx * side });
      return { id: boon, ...w, taking: 0 };
    });
  }

  function take(o: Offer) {
    if (!part || !offers.includes(o)) return;
    offers = [];
    part.boons = { ...part.boons, [o.id]: held(part.boons, o.id) + 1 };
    if (o.id === 'feast') getState().healPlayer(getState().maxHealth);
    setPowers();
    powers.took(o.id);
    show('nova', 700, { x: o.x, y: o.y + 0.2, z: o.z, r: 5 });
    getState().playSpatialSound?.('powerTaken', [o.x, o.y + 1, o.z], 1, 40);
    // A power taken in the middle of a fight is a latecomer's, and says nothing of the rest after it.
    if (record().run?.phase === 'rest') request('missions.rift.ready');
  }
  onAct('missions.rift.ready', (_args, by) => { if (record().run?.phase === 'rest') ready.add(by.id); });
  onAct('missions.rift.wake', (_args, by) => { if (!record().run && upThere(by)) { clearAway(); ask('begin', Math.max(1, Math.round(Date.now() / 1000))); } });

  /** The run is over for this player, whichever way: what they carry off, said once. */
  function finish(way: Way) {
    const p = part;
    if (!p || p.over) return;
    p.over = true;
    tellLoot();
    offers = []; vents = [];
    setState({ riftPowers: null });
    const best = record().best, next = nextPrize(best), first = p.cleared > p.before;
    // The record is of waves beaten; a fall is told by the wave the screen said they were in.
    setState({ missionCard: { id: `mission.rift.card.${first ? 'best' : way}`, at: now(), vars: { wave: first ? p.cleared : p.wave, coins: p.coins, crates: p.crates, kills: p.kills, best, next: next?.[0] ?? 0 }, ...(next ? { over: `mission.rift.next.${next[1]}` } : {}) } });
  }

  /** Those still to come, and how many as every friend's screen counts them. */
  const setQueue = (foes: Foe[]) => { queue = foes; if (getState().riftToCome !== foes.length) setState({ riftToCome: foes.length }); };
  /** The wave that has just been called, before any of it stands. */
  const muster = (wave: number) => { setQueue([...waveOf(wave, Math.max(1, inside().length)).foes]); sentAt = now() + BREATH_MS; ready.clear(); restAt = 0; readyAt = 0; };
  /** Nothing of the last run is left for the next. */
  const clearAway = () => { setQueue([]); sentAt = 0; restAt = 0; readyAt = 0; emptyAt = 0; ready.clear(); };
  /** The leader's part in the waves. */
  function lead() {
    const r = record(), run = r.run, t = now();
    if (!run) { clearAway(); if (mine().length) kit.sweep(() => true); return; }
    const here = inside();
    if (here.length) emptyAt = 0;
    else if (!emptyAt) emptyAt = t;
    else if (t - emptyAt > EMPTY_MS) { clearAway(); kit.sweep(() => true); ask('end'); return; }
    if (run.phase === 'fight') {
      if (!sentAt) muster(run.wave);
      const up = mine().length;
      if (queue.length && t > sentAt && up < crowdOf(run.wave, here.length)) {
        for (const foe of queue.slice(0, 3)) send(foe, run.wave, here);
        setQueue(queue.slice(3));
        sentAt = t + 400;
      }
      if (!queue.length && !up && t > sentAt) { sentAt = 0; restAt = t; ask('clear', run.wave); }
      return;
    }
    if (!restAt) restAt = t;
    const all = here.length > 0 && here.every((p) => ready.has(p.id));
    if (!readyAt && (all || t - restAt > REST_MOST_MS)) readyAt = t;
    if (readyAt && t - readyAt > BREATH_MS) { sentAt = 0; ask('next', run.wave); }
  }

  /** One monster out of the ground, away from everyone. */
  function send(foe: Foe, wave: number, here: readonly Xyz[]) {
    const kind = MOB_TYPES[foe.type] ?? MOB_TYPES.moss_brute, type = MOB_TYPES[foe.type] ? foe.type : 'moss_brute';
    let at: Local = { x: 0, h: 0, z: 0 }, best = -1;
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2, d = foe.boss ? Math.random() * 6 : 7 + Math.random() * 9;
      const p = { x: Math.sin(a) * d, h: 0, z: Math.cos(a) * d }, w = kit.world(p);
      const near = Math.min(...here.map((q) => Math.hypot(q.x - w.x, q.z - w.z)), 12);
      if (near > best) { best = near; at = p; }
    }
    const s = strengthOf(wave, metAs(getState(), inside())), rank = foe.elite ? ELITE_RANKS[foe.elite] : { hp: 1, damage: 1 };
    const g = foe.boss, health = Math.min(60000, Math.round((g ? g.health : kind.health * rank.hp * 0.7) * s.health));
    const { trait, affix } = wearsOf(foe, wave, [Math.random(), Math.random(), Math.random(), Math.random()]);
    const id = kit.place(type, at, {
      health, maxHealth: health, damage: Math.min(500, Math.round(kind.damage * rank.damage * s.damage * (g ? 0.85 : 1))), speed: kind.speed * s.speed * (g?.speed ?? 1),
      passive: false, isAggro: true, missionFloor: site()!.floor, ...(foe.elite ? { elite: foe.elite } : {}), ...(g ? { great: 'rift', missionBoss: true, missionSize: g.size, missionStandoff: g.stands, missionReach: g.stands + 0.4 } : {}),
    });
    const e = (trait || affix) && mine().find((m) => m.id === id);
    if (e) dress(e, trait, affix);
  }

  /** The rock the monsters stand on ends: one that is over nothing falls, and whoever threw it there has the kill. */
  function dropThrown() {
    for (const e of mine()) {
      const p = localOf(e.position);
      if (overRock(p.x, p.z, -0.3) && p.h > -2) {
        if (!met.has(e.id)) { met.add(e.id); show('flash', 520, { x: e.position.x, y: e.position.y + 0.4, z: e.position.z, r: e.missionBoss ? 7 : 2.6, color: '#FFC04A', told: true }); show('quake', 620, { x: e.position.x, y: e.position.y - 0.4, z: e.position.z, r: e.missionBoss ? 6 : 2.4, color: '#FFC04A', seed: Math.random(), told: true }); }
      } else if (e.remote) continue;
      else if (!e.missionBoss) GameMethods.damageMob?.(e.id, Math.ceil(e.health) + 1, 'physical', 'player');
      else {
        // A great one climbs back up. One that went over the edge was beaten a plate at a time under the island, and whoever fought it struck the bare rock till it was.
        const k = Math.min(1, (edgeAt(p.x, p.z) - 3) / Math.max(0.1, Math.hypot(p.x, p.z))), w = kit.world({ x: p.x * k, h: 0, z: p.z * k });
        e.position.set(w.x, w.y + 0.5, w.z);
        e.slide = null; e.snapSync = true; e.staggerUntil = now() + 1200;
        sound('riftLand', { x: p.x * k, h: 0, z: p.z * k }, 0.8);
      }
    }
  }

  /** The ground splits under the player, a moment after it glows: worth luring a monster onto. */
  function stepVents(p: Xyz) {
    const run = record().run, t = now();
    if (run?.phase === 'fight' && fighting() && waveOf(run.wave).fire && t > ventAt && mine().length) {
      ventAt = t + Math.max(2600, 5200 - run.wave * 110);
      const n = Math.min(3, 1 + Math.floor(run.wave / 8)), l = localOf(p);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, d = i ? 4 + Math.random() * 3 : 0;
        const q = { x: l.x + Math.sin(a) * d, h: 0, z: l.z + Math.cos(a) * d };
        if (overRock(q.x, q.z, 1)) vents.push({ ...kit.world(q), at: t + VENT.fuseMs + i * 160, blown: false });
      }
      sound('ignite', { ...l, h: 0 }, 0.55, 40);
    }
    for (const v of vents) {
      if (v.blown || t < v.at) continue;
      v.blown = true;
      show('flash', 460, { x: v.x, y: v.y + 1, z: v.z, r: 4.2, color: '#FF7A2A' });
      getState().playSpatialSound?.('magicExplosion', [v.x, v.y, v.z], 0.9, 50);
      const s = strengthOf(run?.wave ?? 1, metAs(getState(), [{ self: true }]));
      if (Math.hypot(p.x - v.x, p.z - v.z) < VENT.r && p.y - FEET_M - v.y < 1.1) getState().damagePlayer?.(Math.round(VENT.damage * s.damage), 'rift', v as never, 'rift:vent');
      for (const e of mine()) {
        if (e.remote || Math.hypot(e.position.x - v.x, e.position.z - v.z) > VENT.r + 0.4) continue;
        GameMethods.damageMob?.(e.id, Math.round(e.maxHealth * (e.missionBoss ? 0.05 : 0.3)), 'fireball', 'player-dot');
      }
    }
    vents = vents.filter((v) => t - v.at < 700);
  }

  /** The beam: whoever steps into it rises, or goes down. */
  function stepRide({ world, body }: Stage) {
    if (!body) return;
    const t = now(), p = kit.me(), ground = footY();
    const place = (l: Local) => { placeBody(world as never, body as never, kit.world(l)); leaveTravel(); };
    if (thrown) {
      // Fallen up there: set down by the beam's foot, on their feet; at the land's own height where that ground is not loaded.
      const w = kit.world({ x: BEAM.x, h: 0, z: DOWN_Z });
      thrown = false;
      place({ x: BEAM.x, h: (ground ?? surfaceBlockAt(w.x, w.z).surfaceY + 1) - site()!.floor + BODY_M, z: DOWN_Z });
      landedAt = t;
      return;
    }
    if (ride) {
      const k = Math.min(1, (t - ride.at) / RIDE_MS), e = k * k * (3 - 2 * k);
      place({ x: BEAM.x, h: ride.from + (ride.to - ride.from) * e, z: BEAM.z });
      if (k < 1) return;
      place({ x: BEAM.x, h: ride.to, z: ride.up ? UP_Z : DOWN_Z });
      if (ride.up) { if (!record().seen) ask('seen'); sound('riftLand', { x: 0, h: 0, z: UP_Z }); }
      ride = null;
      landedAt = t;
      return;
    }
    if (t - landedAt < 700 || ground === null || Math.hypot(p.x - BEAM.x, p.z - BEAM.z) > BEAM.r * 0.85 || getState().isAlive === false) return;
    const low = ground - site()!.floor, feet = p.h - FEET_M;
    const up = feet < low + 5, down = Math.abs(feet) < 5;
    if (!up && !down) return;
    if (riding()) dismount();
    ride = { up, at: t, from: feet + BODY_M, to: (up ? 0 : low) + BODY_M + 0.05 };
    sound('riftRise', { x: BEAM.x, h: up ? low : 0, z: BEAM.z }, up ? 1 : 0.8);
  }

  on(EVENTS.mobKill, (_type, _at, source, e) => {
    if (e?.mission !== id || !fighting() || (source !== 'player' && source !== 'player-dot')) return;
    part!.kills += 1;
    powers.killed(part!.boons, e);
  });
  GameMethods.riftLoot = (item: string) => { loot.set(item, (loot.get(item) ?? 0) + 1); };
  GameMethods.blowLanded = (e: Mob) => { const b = boons(); if (b) powers.blow(b, e); };

  return {
    id, site, record, ask, changed: kit.changed,
    aside: true as const,
    wake: WAKE_M,
    /** On the island nothing else has the player, however near another mission's ground comes under it. */
    claims: () => upThere(me()),
    inside: upThere,
    apart: () => ride !== null || upThere(me()), // what walks the land goes as the beam takes them, and not before their eyes up there
    middle: () => { const s = site(); return s && { x: s.x, z: s.z }; },
    near: (m: number) => !!site() && kit.near(me(), m),
    ground: footY,
    offers: () => offers as readonly Offer[], looked: seenStone,
    boons: () => part?.boons ?? null,
    vents: () => vents as readonly Vent[],
    ride: () => ride,
    flashAt: () => flashAt,
    wavedAt: () => wavedAt,
    /** What the screen says of the run while the player is in it (hud.tsx). */
    view() {
      const run = record().run;
      if (!run || !part || part.over || !upThere(me())) return null;
      const all = mine(), boss = all.find((e) => e.missionBoss);
      return { wave: run.wave, phase: run.phase, left: all.length + getState().riftToCome, boons: part.boons, offers: offers.map((o) => o.id), seen: seenStone()?.id ?? null, prize: nextPrize(record().best), boss: boss ? { type: boss.type, health: boss.health / boss.maxHealth } : null };
    },
    goal() {
      if (!site()) return null;
      const p = me();
      if (upThere(p)) return record().run ? null : 'mission.rift.go.heart';
      const l = kit.me();
      return Math.hypot(l.x - BEAM.x, l.z - BEAM.z) < 10 ? 'mission.rift.go.beam' : null;
    },
    /** Between two waves they may go home, and the way is not seen for the fire round the edge: the arrow and the light itself show it then. A boy of 14 looked for it and fought ten waves more. */
    leaving: () => resting() && upThere(me()),
    mark: () => (resting() && upThere(me()) ? { ...kit.world({ x: BEAM.x, h: 0, z: BEAM.z }), key: 'compass.next' as const, hideWithin: 2 } : null),
    sheds: (x: number, y: number, z: number) => { if (!site() || y < site()!.floor || y > site()!.floor + 24) return false; const l = kit.local(x + 0.5, y, z + 0.5); return overRock(l.x, l.z, -2) && 'rift-sheds'; },
    /** A swing at the heart begins a run; at a power's stone, takes it. */
    swing(at: Vector3, dir: Vector3) {
      if (!upThere(at)) return false;
      const o = aimedAt(at, dir);
      if (o && risen()) { take(o); return true; }
      return atHeart(at, dir) && request('missions.rift.wake');
    },
    bellAhead: (at: Vector3, dir: Vector3) => upThere(at) && (!!aimedAt(at, dir) || !record().run),
    use() {
      if (!upThere(me())) return false;
      const o = nearestStone();
      if (o) { if (risen()) take(o); return true; }
      return !record().run && request('missions.rift.wake');
    },
    offer: () => (!upThere(me()) ? null : nearestStone() ? 'act.riftPower' : record().run ? null : 'act.rift'),
    riseAt(fell: Xyz) {
      const y = site() && kit.near(fell, 45) ? footY() : null;
      if (y === null || localOf(fell).h < -8) return null;
      const w = kit.world({ x: BEAM.x, h: 0, z: DOWN_Z });
      return { kind: 'mission', x: w.x, y, z: w.z };
    },
    /** The blow that would fell them: once for each second wind they hold it is a rising, and then the end of their run. */
    catches(key: string) {
      if (!site() || !fighting() || !upThere(me())) return false;
      const s = getState(), p = part!;
      flashAt = now();
      if (p.risen < held(p.boons, 'phoenix')) {
        p.risen += 1;
        setState({ playerHealth: Math.round(s.maxHealth * 0.5), _spawnTime: Date.now() - 3000 });
        powers.rise(me());
        s.addNotification?.('mission.rift.said.phoenix', 'reward');
        return true;
      }
      // A breath of safety where they land (store damagePlayer reads the same stamp after a spawn).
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
      if (!r.heard && leadsWorld() && mended(s.missions) > 0 && s.isDay !== false && !s.siege) ask('heard');
      const up = s.isAlive !== false && upThere(me());
      if (run) {
        if (up && !ride && !thrown && (!part || part.id !== run.id || part.over)) join(run);
        if (part && !part.over) {
          // Off the edge, or down the beam: a run ends where the island does, a moment later than a stumble.
          if (up) offAt = 0;
          else if (!offAt) offAt = now();
          else if (now() - offAt > 900) { offAt = 0; finish('left'); }
          if (up) part.wave = run.wave;
        }
      } else if (up && !ride && now() - landedAt > 900) {
        const p = kit.me();
        if (Math.hypot(p.x, p.z) < HEART_M && p.h < 5) request('missions.rift.wake');
      }
      if (tellAt && now() > tellAt) tellLoot();
      if (leadsWorld()) lead();
      if (met.size > 200) { const up = new Set<number | string>(mine().map((e) => e.id)); for (const e of met) if (!up.has(e)) met.delete(e); }
    },

    /** Every drawn frame, before anything else in it has looked at where the player is. */
    frame(stage: Stage) {
      const choosing = offers.length > 0 || !!missionRuns().lanterns?.offers?.().length; // its powers are chosen the same way on the Lantern Road
      if (!!getState().riftChoosing !== choosing) setState({ riftChoosing: choosing });
      if (!site()) return;
      if (record().run) dropThrown(); // also for a friend who is up there while the host is not
      if (!kit.near(me(), 90)) return;
      stepRide(stage);
      const p = me();
      stepVents(p);
      const b = boons();
      if (b && record().run?.phase === 'fight' && upThere(p)) powers.step(b, p);
      const seen = seenStone();
      if (risen()) for (const o of offers) {
        const inIt = Math.hypot(o.x - p.x, o.z - p.z) < STONE_M && (o.taking > 0 || o === seen);
        o.taking = inIt ? Math.min(1, o.taking + stage.dt / TAKE_S) : Math.max(0, o.taking - stage.dt * 3);
        if (o.taking >= 1) { take(o); break; }
      }
    },
    away() { if (part && !part.over) finish('left'); },
    reset() {
      clearAway(); part = null; offers = []; vents = []; ride = null; thrown = false; loot.clear(); tellAt = 0; met.clear(); powers.reset();
      if (getState().riftPowers) setState({ riftPowers: null });
      kit.reset();
      if (leadsWorld() && record().run) ask('end'); // a world saved in the middle of a run opens with none
    },
  };

  function risen() { return now() - offeredAt > RISEN_MS; }
  /** Whether a blow along `dir` meets the heart that waits to begin a run. */
  function atHeart(at: Xyz, dir: Xyz): boolean {
    const p = localOf(at), d = kit.localDir(dir), m = Math.hypot(p.x, p.z);
    return !record().run && m < HEART_M + BLADE_M && p.h < 5 && -(p.x * d.x + p.z * d.z) > 0.6 * m * Math.hypot(d.x, d.z);
  }
  /** The power's stone a press of Talk would take from here. */
  function nearestStone(): Offer | null {
    const p = me(), o = offers.map((q) => ({ q, d: Math.hypot(q.x - p.x, q.z - p.z) })).sort((a, b) => a.d - b.d)[0];
    return o && o.d < STONE_REACH_M + 1 ? o.q : null;
  }
  /** The one in the middle of the player's view, whose words the screen repeats large. */
  function seenStone(): Offer | null {
    const e = getState().gameCamera?.matrixWorld.elements;
    return e && offers.length ? aimedAt(me(), { x: -e[8], y: 0, z: -e[10] }, 14) : null;
  }
  /** The power's stone the player looks at from close by. */
  function aimedAt(at: Xyz, dir: Xyz, reach = STONE_REACH_M): Offer | null {
    const flat = Math.hypot(dir.x, dir.z) || 1;
    let best: Offer | null = null, off = 0.86;
    for (const o of offers) {
      const dx = o.x - at.x, dz = o.z - at.z, d = Math.hypot(dx, dz);
      const facing = (dx * dir.x + dz * dir.z) / ((d || 1) * flat);
      if (d < reach && facing > off) { off = facing; best = o; }
    }
    return best;
  }
}
