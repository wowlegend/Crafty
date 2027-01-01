// run.ts: the lords of the dark in the running game. The world's leader settles who comes (rules.ts) at the dawn before, stands it up as the night's
// last wave (night/siegeRun.ts NightLord), with its lamps and its halves, and says when it has won or fallen; every browser counts how its own
// player fights, steps the fight (fight.ts), and pays its own player. What a world has of them is the store's `lords`, shared and saved.
import { darkHour } from '../../game/fireOut.ts';
import { depthOf, heldNow, leavesAt, paysAt } from '../../game/dark.ts';
import { Color } from 'three';
import type { Ally, Mob } from '../../ecs/entity.ts';
import type { GameState } from '../../store/gameState.ts';
import type { Flat, Point } from '../../types/place.ts';
import { GameMethods, type DamageKind, type DamageSource, type Judged } from '../../GameMethods.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { mobsQuery } from '../../ecs/world.ts';
import { emit, EVENTS, on } from '../../game/eventBus.ts';
import { bloodTonight, tonight } from '../../game/bloodMoon.ts';
import { isDuskApproaching } from '../../game/dayPhase.ts';
import { HALF_CYCLE_UNITS } from '../../game/dayNight.ts';
import { MOB_TYPES } from '../../game/mobTypes.ts';
import { relicTier, RELIC_MAX_TIER, type GiftName } from '../../game/relics.ts';
import { retireMob } from '../../game/retireMob.ts';
import { trophyOf, type Trophy } from '../../game/sets.ts';
import { isWorldFrozenNow, playNow, worldNow } from '../../game/worldClock.ts';
import { isPlayerSource } from '../../combat/damageSource.ts';
import { playerBlow } from '../../combat/damage.js';
import { isHostile } from '../../combat/targeting.ts';
import { inSession, leadsWorld, net } from '../../net/role.ts';
import { earnStep } from '../../game/looks.ts';
import { me, players } from '../../net/players.ts';
import { t } from '../../i18n/i18n.ts';
import { landOf } from '../../world/worldSeed.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../../world/homeAnchor.ts';
import { film } from '../../missions/shot.ts';
import { show } from '../../powers/stage.ts';
import type { MobLook } from '../../render/feedbackGrammar.ts';
import type { NightLord } from '../siegeRun.ts';
import { BODIES, FRESH, deeper, isGreat, lordOf, MOST_MARKS, NATURES, returned, sanitize, strengthOf, type Book, type Lean, type Lord, type Mark, type Nature } from './rules.ts';
import { aloft, forgetFight, isLord, lampsUp, lordsUp, naturesOf, nightLords, stepFight, strikes } from './fight.ts';
import { hintOf, nameNow, nameOf } from './words.ts';
import { SIGNS } from './signs.ts';

export interface LordDoor {
  /** What a blow on `e` comes to: a lord's by its natures; any other's as it was, and counted. `how` and `told` as fight.ts strikes. */
  takes(e: Mob, damage: number, type: DamageKind, source: DamageSource, seeps: boolean, how?: Judged, told?: boolean): number;
  /** The clock waits: a lord stands and is fought, and the night is all but over. */
  holdsDawn(): boolean;
  /** The light on a lord's edge says what it is. */
  edge(e: Mob | Ally, look: MobLook): void;
}

const GIFT_OF: Readonly<Record<Nature, GiftName>> = {
  unburnt: 'Unburnt Coal', mirrored: 'Mirror Shard', stone: 'Stone Face', many: 'Hollow Seed', thirsting: 'Dry Gullet',
  tethered: 'Borrowed Lamps', digging: 'Burrow Claw', veiled: 'Night Lamp', thieving: 'Light Fingers', twice: 'Second Skin',
};
export const giftOf = (n: Nature) => GIFT_OF[n];

/** How far into the night, in shares of it, a lord waits for the waves no longer, and where the clock waits for it. */
const HURRIES_AT = 0.68, HOLDS_AT = 0.965;
/** Nobody has struck it for this long, ms of the world's clock: whoever hides from it, or cannot come to it, has their dawn, and it goes unbeaten. */
export const WAITS_MS = 75000;
/** And the fire being out, for so long since the last blow at it. */
const FINISH_MS = 12_000;
/** Dark lamps stand this far from where it came up, and take this many light blows. */
const LAMP = Object.freeze({ out: 7.5, blows: 2.6, most: 3 });
/** Whoever was this near while it stood has fought it; and whoever was this near as it fell is paid. */
const FOUGHT_M = 46, PAID_M = 70;
/** This near the Hearth by day, whoever is coming is seen in it. */
export const SEEN_M = 7.5;
const PAY = Object.freeze({ coins: 45, aNight: 9, most: 200, xp: 60, xpANight: 18, xpMost: 420 });

/** This browser's own part in it, which the views read (hud.tsx): the lord whose fight is on or was last, since when, and how it ended. */
export const moment: { lord: Lord | null; at: number; end: '' | 'won' | 'lost'; endAt: number; gifts: { name: GiftName; tier: number }[]; full: number } = { lord: null, at: -Infinity, end: '', endAt: -Infinity, gifts: [], full: 1 };

/** Whether a piece of a lord's suit is theirs, on them, in the bag or in a chest, where the chests are nobody else's too. */
const holds = (s: GameState, i: Trophy) => (s.inventory?.blocks?.[i] ?? 0) > 0 || Object.values(s.equipment ?? {}).includes(i) || !inSession() && [...(s.chests?.values?.() ?? [])].some((c) => (c?.inventory?.[i] ?? 0) > 0);
/** What this player would win of `lord`: a piece of what it is. */
export const leaves = (s: GameState, lord: Pick<Lord, 'type'>) => trophyOf(lord.type, (i) => holds(s, i));

let rawRead: unknown, bookRead: Book = FRESH;
/** The world's book of lords, checked once each time it changes. */
export function book(s: Pick<GameState, 'lords'> = useGameStore.getState()): Book {
  if (s.lords !== rawRead) { rawRead = s.lords; bookRead = sanitize(s.lords); }
  return bookRead;
}
/** Whoever is coming, as the step of the dark that is picked makes them (game/dark.ts). */
export function theirs(s: Pick<GameState, 'lords' | 'dark' | 'worldSeed'>): Lord | null {
  const { coming } = book(s), { natures } = depthOf(s.dark);
  return coming && natures ? deeper(coming, natures, s.worldSeed ?? 0) : coming;
}
/** Who comes tonight, or stands now; null on a world's first day, when the fire shows nobody yet, unless `whoever`. */
export function comingIn(s: GameState, whoever = false): Lord | null {
  const coming = theirs(s);
  return coming && coming.night === tonight(s) && (whoever || coming.night > 1 || !s.isDay) ? coming : null;
}

/** Where the last one stood last. */
export const lastAt = { x: 0, y: HEARTH_Y, z: 0 };

export function installLords(): NightLord {
  const store = useGameStore, get = store.getState;
  const write = (patch: Partial<Book>) => store.setState({ lords: { ...book(), ...patch } });
  const count: Partial<Record<Lean, number>> = {};
  let counted = false, savedAt = 0, stoodAt = { x: 0, y: 0, z: 0 }, still = 0, flameWas = 1, seconds = 0;
  let door: Parameters<NightLord['bind']>[0] | null = null;
  let known = lastNight(book()), seen = 0, dusk = 0;
  const fought = new Set<number>(), halves = new Map<number, number>(), sipped = new Map<number, number>(), lamped = new Set<number>(), entered = new Set<number>();
  let lampsLeft = 0, beats = 0, struckAt = -Infinity, life = 0, loss: { how: 'fell' | 'fire' | 'left'; name: readonly [number, number]; back: boolean } | null = null;
  let out = false;
  const fights = () => worldNow() - struckAt < FINISH_MS;
  const add = (k: Lean, n: number) => { count[k] = (count[k] ?? 0) + n; counted = true; };
  const tally = () => { const out: Partial<Record<Lean, number>> = { ...book().tally }; for (const [k, n] of Object.entries(count)) out[k as Lean] = (out[k as Lean] ?? 0) + n!; return out; };
  const seed = () => get().worldSeed ?? 0;

  /** On the leader: somebody is always coming. */
  const settle = () => {
    const s = get(), night = tonight(s), { coming, marks } = book();
    if (coming && coming.night >= night) return;
    const next = coming ? { ...coming, night } // it never came: it still will
      : lordOf({ seed: seed(), night, tally: tally(), before: marks });
    write({ coming: next, tally: {} });
    for (const k of Object.keys(count)) delete count[k as Lean];
    counted = false;
  };

  GameMethods.lords = {
    takes(e, damage, type, source, seeps, how, told) {
      if (isLord(e)) { if (source !== 'ally') struckAt = worldNow(); return strikes(e, damage, type, source, seeps, worldNow(), how, told); }
      if (e.missionLamp || !isHostile(e)) return damage;
      if (source === 'ally') { add('friend', Math.min(damage, e.maxHealth) / Math.max(1, playerBlow(get()))); return damage; }
      if (!isPlayerSource(source)) return damage;
      const light = Math.max(1, playerBlow(get())), n = Math.min(damage, Math.max(e.health, 0)) / light;
      add(type === 'fireball' ? 'fire' : type === 'iceball' ? 'frost' : type === 'lightning' ? 'storm' : type === 'arcane' ? 'void' : isGreat({ damage, type, light, seeps }) ? 'great' : 'blade', n);
      return damage;
    },
    holdsDawn() {
      const s = get();
      return darkHour(s) || !s.isDay && !s.dawnRush && !!s.siege && !s.siege.broken && nightShare(s) > HOLDS_AT && worldNow() - struckAt < WAITS_MS && nightLords().length > 0;
    },
    edge(e, look) {
      const n = naturesOf(e)[0];
      if (!n || look.telegraph > 0.2) return;
      look.rim.lerp(e.missionBrittle ? BRITTLE : RIMS[n], 0.75);
    },
  };

  on(EVENTS.mobKill, (_type, _at, source, e) => { if (e && source === 'player' && isHostile(e)) add('kills', 1); });
  on(EVENTS.verbUsed, (verb) => { if (verb === 'dodge' || verb === 'perfectDodge') add('dodge', 1); });
  on(EVENTS.dawn, () => {
    fought.clear();
    for (const e of [...nightLords(), ...lampsUp()]) if (leadsWorld()) retireMob(e);
    if (leadsWorld()) settle();
  });

  /** It won: the night is over, and it will be back. */
  const loses = (how: 'fell' | 'fire') => {
    const lord = book().coming;
    if (!lord) return;
    const back = returned(lord, how, { seed: seed(), tally: tally() });
    write({ coming: back ?? lordOf({ seed: seed(), night: lord.night + 1, tally: tally(), before: [...book().marks, lord] }), tally: {} });
    for (const k of Object.keys(count)) delete count[k as Lean];
    for (const e of [...nightLords(), ...lampsUp()]) { e.missionLost = true; retireMob(e); }
    fought.clear();
    door?.lose(how === 'fire');
  };

  /** Its fall, on every browser, as the stone goes up in the book. */
  const won = (mark: Mark) => {
    moment.end = 'won'; moment.endAt = playNow(); moment.gifts = [];
    const s = get(), p = me(), here = Math.hypot(p.x - lastAt.x, p.z - lastAt.z) < PAID_M;
    if (!here) return;
    emit(EVENTS.tookPart, 'lord');
    const twice = mark.beat > 0 ? 2 : 1, n = mark.night, pays = twice * paysAt(s.dark.step);
    s.addCoins?.(Math.round(pays * Math.min(PAY.most, PAY.coins + PAY.aNight * n)));
    s.grantXP?.(Math.round(pays * Math.min(PAY.xpMost, PAY.xp + PAY.xpANight * n)), 'Quest');
    // Its gift is of its nature: one they have not got first, else one that can still grow. Double for the one that came back.
    const has = (g: GiftName) => Object.values(s.equipment ?? {}).includes(g) || (s.inventory?.blocks?.[g] ?? 0) > 0;
    const all = mark.natures.map(giftOf), order = [...all.filter((g) => !has(g)), ...all.filter((g) => has(g) && relicTier(s.relicTiers, g) < RELIC_MAX_TIER), ...all];
    for (const g of [...new Set(order)].slice(0, twice)) {
      GameMethods.takeRelic?.(g);
      moment.gifts.push({ name: g, tier: relicTier(get().relicTiers, g) });
    }
    // And a piece of what it was, which falls out of it: the next they lack of its kind's suit, which bears its name from then on.
    const theirs = new Set<Trophy>();
    for (let i = 0; i < twice; i++) {
      const piece = trophyOf(moment.lord?.type ?? '', (p) => theirs.has(p) || holds(s, p));
      if (!piece) break;
      theirs.add(piece);
      useGameStore.setState((now) => ({ trophies: { ...now.trophies, [piece]: [mark.name[0], mark.name[1], mark.night] } }));
      GameMethods.spawnLootDrop?.(piece, 0, [lastAt.x, lastAt.y + 0.6, lastAt.z], 0.6 + 0.5 * i);
    }
    // On a step of the dark it leaves a weapon as well, as strong as the step; under a red moon its blood lords do (night/bloodPay.ts).
    if (s.dark.step > 0 && !(s.bloodViews && bloodTonight(s))) GameMethods.dropCrate?.([lastAt.x, lastAt.y, lastAt.z], 1.4, 'lord', leavesAt(s.dark.step));
    // And its tread: what comes up where they set their feet, if they like.
    const step = earnStep(moment.lord?.type ?? '');
    if (step) setTimeout(() => get().addNotification?.('step.won', 'quest', { vars: { step: t(`step.${step}`) } }), 5200);
  };

  /** It is here: its name on every screen, and a look at it. */
  const enters = (e: Mob) => {
    const up = e.mission === 'lanterns', lord = up ? aloft.lord : theirs(get());
    if (!lord) return;
    nameNow(lord);
    if (up) Object.assign(aloft, { at: playNow(), full: Number(e.missionFull) || e.maxHealth });
    else Object.assign(moment, { lord, at: playNow(), end: '', gifts: [], full: Number(e.missionFull) || e.maxHealth });
    const p = e.position, k = Number(e.missionSize) || 1, s = get();
    s.playSpatialSound?.('lordRises', [p.x, p.y + 1, p.z], 1, 120);
    s.triggerCameraShake?.(1.2);
    show('ring', 'void', { x: p.x, y: p.y - 0.3, z: p.z }, 1100, 9);
    show('burst', 'dust', { x: p.x, y: p.y + 0.6, z: p.z }, 700, 4);
    const lands = { x: p.x, y: p.y - 0.3, z: p.z };
    setTimeout(() => { show('ring', 'dust', lands, 620, 6); get().triggerCameraShake?.(1.6); get().playSpatialSound?.('slam', [lands.x, lands.y + 1, lands.z], 0.6, 80); }, 860);
    const q = me(), away = Math.hypot(q.x - p.x, q.z - p.z);
    if (s.isAlive === false || away > 45) return;
    // From low before it, on the side the player stands, up to its face.
    // And when the player has their own eyes back, they look at it.
    s.gameCamera?.rotation.set(0.04, Math.atan2(q.x - p.x, q.z - p.z), 0, 'YXZ');
    const look = { x: p.x, y: p.y + 0.3 * k, z: p.z }, lookTo = { x: p.x, y: p.y + 0.85 * k, z: p.z }, toward = Math.atan2(q.x - p.x, q.z - p.z);
    const floor = (x: number, z: number) => s.getMobFloor?.(x, z, p.y + 9) ?? p.y - 0.5;
    const from = { x: 0, y: 0, z: 0 }, to = { x: 0, y: 0, z: 0 };
    // Wherever the land leaves the eye room: first on the player's side, then round it.
    for (const turn of [0.35, -0.35, 1, -1, 1.8, -1.8, 2.7, -2.7]) {
      const place = (o: Point, out: number, a: number, up: number) => { o.x = p.x + Math.sin(a) * out; o.z = p.z + Math.cos(a) * out; o.y = Math.max(p.y + up, floor(o.x, o.z) + 0.55); };
      place(from, 5.2 + 2.2 * k, toward + turn, 0.35); place(to, 3.4 + 2 * k, toward + turn * 0.6, 0.5 + 0.35 * k);
      // Nor through the Hearth's own flames.
      const past = (o: Point) => { const dx = p.x - o.x, dz = p.z - o.z, u = Math.min(1, Math.max(0, ((HEARTH_BRAZIER.x - o.x) * dx + (HEARTH_BRAZIER.z - o.z) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(o.x + dx * u - HEARTH_BRAZIER.x, o.z + dz * u - HEARTH_BRAZIER.z) > 2.8; };
      const sees = (o: Point) => past(o) && (GameMethods.wallBetween?.(o, { x: p.x, y: p.y + 0.6 * k, z: p.z }) ?? null) === null && [0.25, 0.5, 0.75].every((u) => floor(o.x + (p.x - o.x) * u, o.z + (p.z - o.z) * u) < o.y + (p.y + 0.4 * k - o.y) * u);
      if (from.y < p.y + 3 && to.y < p.y + 3 && sees(from) && sees(to)) break;
    }
    film([{ from, to, look, lookTo, ms: 2700, title: 'mission.lord', opens: 0.8 + 1.1 * k }]);
  };

  /** The leader's part, four times a second while one stands: its lamps, its other halves, and whether it has won. */
  const leads = (up: Mob[]) => {
    const s = get(), first = up[0];
    // On the last step of the dark a fall is the end of the night, whoever of it stands.
    if (s.siege && !s.siege.broken && depthOf(s.dark).fall && players().some((p) => !p.alive && Math.hypot(p.x - HEARTH_BRAZIER.x, p.z - HEARTH_BRAZIER.z) < FOUGHT_M)) {
      s.addNotification?.('dark.fell', 'danger'); net.tell?.('dark.fell', 'danger');
      loses('fell');
      return;
    }
    if (first && naturesOf(first).includes('tethered') && lampsLeft > 0 && !lamped.has(first.id)) {
      const i = LAMP.most - lampsLeft, turn = (i / LAMP.most) * Math.PI * 2 + (landOf(seed()) % 7), out = LAMP.out + (i % 2) * 2;
      for (let k = 0; k < 6 && lampsLeft === LAMP.most - i; k++) {
        const a = turn + k * 0.35, x = first.position.x + Math.sin(a) * out, z = first.position.z + Math.cos(a) * out, health = Math.round(playerBlow(s) * LAMP.blows);
        s.spawnMob?.(x, z, 'skitterling', null, { source: 'mission', group: 'lords', tag: { mission: 'lords', missionLamp: i + 1, missionBody: true, isStatic: true, passive: false, nameKey: 'mission.lamp', health, maxHealth: health, damage: 0, speed: 0 }, onAdd: () => { lampsLeft -= 1; } });
      }
    }
    for (const e of up) {
      const n = Number(e.missionHalves) || 0;
      if (n <= (halves.get(e.id) ?? 0)) continue;
      const a = e.rotation + Math.PI / 2, x = e.position.x + Math.sin(a) * 1.8, z = e.position.z + Math.cos(a) * 1.8;
      const marks = Object.fromEntries(Object.entries(e).filter(([k]) => k.startsWith('mission')));
      // What it has drunk and how often it fell apart are its own to count from here.
      s.spawnMob?.(x, z, e.type, null, { source: 'mission', group: 'lords', tag: { ...marks, missionHalves: 0, missionSips: 0, siegeRole: 'captain', siegeWave: e.siegeWave, elite: e.elite, hunts: true, isAggro: true, health: e.health, maxHealth: e.maxHealth, damage: e.damage, speed: e.speed, passive: false } as Partial<Mob>,
        onAdd: (m) => { halves.set(e.id, n); halves.set(m.id, 0); entered.add(m.id); door?.adopt(m); m.staggerUntil = worldNow() + 700; } });
    }
    if (!first) { flameWas = s.hearthFlame ?? 1; return; }
    // A blow of anybody's, on whichever page it was struck.
    const left = up.reduce((n, e) => n + e.health, 0);
    if (left < life) struckAt = worldNow();
    life = left;
    for (const e of up) {
      const n = Number(e.missionSips) || 0;
      if (n <= (sipped.get(e.id) ?? 0)) continue;
      sipped.set(e.id, n);
      if (s.hearthLit !== false) store.setState({ hearthFlame: Math.max(0, Math.round(((get().hearthFlame ?? 1) - 0.25) * 4) / 4) });
    }
    // The fire is out, and so the night is its own: but not before whoever is at blows with it is done. One had it down to a fifth, far from home, when it was gone.
    const flame = get().hearthFlame ?? 1;
    if (flameWas > 0 && flame === 0 && s.hearthLit !== false) { out = true; if (fights()) { s.addNotification?.('lord.finish', 'danger'); net.tell?.('lord.finish', 'danger'); } }
    flameWas = flame;
    if (flame > 0) out = false; // lit again
    if (out && !fights()) { out = false; loses('fire'); return; }
    const all = players();
    for (const p of all) if (p.alive && up.some((e) => Math.hypot(p.x - e.position.x, p.z - e.position.z) < FOUGHT_M)) fought.add(p.id);
    if (fought.size && ![...fought].some((id) => all.some((p) => p.id === id && p.alive))) loses('fell');
  };

  /** What the dawn, the fire and the dusk say of it, once each. */
  const speaks = () => {
    const s = get(), night = tonight(s), lord = comingIn(s, true);
    if (!lord || !s.gameStarted || s.missionShot) return;
    const p = me(), byFire = Math.hypot(p.x - HEARTH_BRAZIER.x, p.z - HEARTH_BRAZIER.z) < SEEN_M && s.hearthLit !== false && Math.abs(p.y - HEARTH_Y) < 5;
    if (s.isDay && byFire && seen !== night) {
      seen = night;
      s.playSpatialSound?.('lordRises', [HEARTH_BRAZIER.x, HEARTH_Y + 2, HEARTH_BRAZIER.z], 1.5, 18);
    }
    if (isDuskApproaching(s.gameTime, s.isDay) && dusk !== night) {
      dusk = night;
      if (s.bloodViews && bloodTonight(s)) return; // the red moon has the word at dusk, and again as the night falls
      const first = night <= 1;
      s.addNotification?.(first ? 'lord.seen.first' : 'lord.near', 'warn', first ? {} : { vars: { who: nameOf(t, lord.name), what: hintOf(t, lord) } });
    }
  };

  const tick = () => {
    if (isWorldFrozenNow()) return;
    const now = worldNow();
    stepFight(now);
    if (++beats % 5) return;
    const s = get(), up = nightLords(), leader = leadsWorld();
    for (const e of lordsUp()) {
      if (e.mission !== 'lanterns') { lastAt.x = e.position.x; lastAt.y = e.position.y; lastAt.z = e.position.z; }
      if (!entered.has(e.id)) { entered.add(e.id); if (!Number(e.missionPart)) enters(e); }
    }
    if (leader) leads(up);
    // Somebody's stone went up, here or on the leader's page.
    const night = lastNight(book(s));
    if (night > known && moment.lord && !moment.end) won(book(s).marks.at(-1)!);
    known = night;
    // It was here and is gone, and has no stone: it won.
    if (moment.lord && !moment.end && !up.length && book(s).coming && (book(s).coming!.night > moment.lord.night) && playNow() - moment.at > 1500) {
      const back = book(s).coming!, left = back.beat === moment.lord.beat; // it was never fought out
      Object.assign(moment, { end: 'lost', endAt: playNow() });
      s.playSpatialSound?.('lordLaughs', [lastAt.x, HEARTH_Y + 2, lastAt.z], 1, 200);
      loss = { how: left ? 'left' : back.how ?? 'fell', name: moment.lord.name, back: left || back.beat > 0 };
    }
    if (loss && s.isDay && s.isAlive !== false) {
      const { how, name, back } = loss;
      loss = null;
      setTimeout(() => get().addNotification?.(back ? `lord.lost.${how}` : 'lord.lost.done', 'quest', { vars: { name: nameOf(t, name) } }), 3200);
    }
    if (++seconds % 4) return;
    speaks();
    const p = me();
    if ((s.fightSize ?? 0) > 0) { if (Math.hypot(p.x - stoodAt.x, p.z - stoodAt.z) < 0.6 && ++still > 1) add('still', 1); } else still = 0;
    stoodAt = { x: p.x, y: p.y, z: p.z };
    if (!s.isDay && s.siege && Math.hypot(p.x, p.z) > 60) add('away', 1);
    if (!leader) return;
    settle();
    // Kept for a reload, and seldom: friends are told of every change.
    if (counted && performance.now() - savedAt > 30000) { savedAt = performance.now(); write({ tally: tally() }); for (const k of Object.keys(count)) delete count[k as Lean]; counted = false; }
  };
  setInterval(tick, 50);

  return {
    who(night) {
      const { coming } = book();
      return coming && coming.night === night ? (MOB_TYPES[coming.type] ? coming.type : 'moss_brute') : null;
    },
    where: (prey) => roomFor(prey),
    tag() {
      const lord = theirs(get())!, body = BODIES[lord.type];
      lampsLeft = lord.natures.includes('tethered') ? LAMP.most : 0;
      return {
        missionLord: lord.natures.join(','), missionBoss: true, missionSize: body.size, missionStandoff: body.stands, missionReach: body.stands + 0.5, nameKey: 'mission.lord',
        missionPart: 0, missionOpen: false, missionBrittle: false, missionStolen: '', missionFed: 0, missionGone: '', missionHidden: false, missionSleeps: false, missionLamps: 0, missionDrinks: false, // its lamps are counted once they stand
        missionThirst: false, missionUp: false, missionSips: 0, missionTossed: 0, missionHalves: 0, missionBumped: false, missionLost: false, missionFull: 1, passive: false, isAggro: true,
      };
    },
    stand(mob, night, might) {
      const lord = theirs(get())!, { health, damage } = strengthOf(lord, might, depthOf(get().dark));
      for (const l of lampsUp()) retireMob(l); // of one that was lost with no fall (night/siegeRun.ts keepCaptain)
      forgetFight(); halves.clear(); lamped.clear(); fought.clear(); sipped.clear(); out = false; flameWas = get().hearthFlame ?? 1; struckAt = worldNow(); life = 0;
      mob.health = mob.maxHealth = health;
      mob.damage = damage;
      mob.missionFull = health;
      mob.speed = (MOB_TYPES[mob.type]?.speed ?? 2) * BODIES[lord.type].pace;
      if (mob.elite === 'bloodlord') mob.missionSize = BODIES[lord.type].size / 1.25; // the red moon has made it bigger already (night/eliteLook.ts)
      mob.toss = { at: worldNow() + 120, h: 2.4, ms: 760 }; // up out of the ground
      mob.staggerUntil = worldNow() + 2500; // it is looked at first
      mob.readyAt = worldNow() + 3200;
    },
    hurries: () => nightShare(get()) > HURRIES_AT,
    stands: () => nightLords().length > 0,
    fell(mob) {
      const e = mobsQuery.entities.find((m) => m.id === mob.id);
      if (nightLords().some((o) => o.id !== mob.id) || (e && (Number(e.missionHalves) || 0) > (halves.get(e.id) ?? 0))) return false;
      const lord = theirs(get());
      if (lord) {
        const mark: Mark = { name: lord.name, natures: lord.natures, night: lord.night, beat: lord.beat };
        write({ marks: [...book().marks, mark].slice(-MOST_MARKS), coming: null });
        // The next is settled at once, so that no page is without one, against how this one was beaten.
        write({ coming: lordOf({ seed: seed(), night: lord.night + 1, tally: tally(), before: book().marks }), tally: {} });
        for (const k of Object.keys(count)) delete count[k as Lean];
        const s = get();
        if (!s.vigil && s.hearthLit !== false && s.hearthFlame > 0) store.setState({ dark: heldNow(s.dark, s.hearthFlame) }); // the night is held (night/deep.ts says so)
      }
      for (const l of lampsUp()) retireMob(l);
      if (e) get().playSpatialSound?.('lordFalls', [e.position.x, e.position.y + 1, e.position.z], 1, 160);
      return true;
    },
    bind(d) { door = d; },
  };
}
/** How far from the player a lord comes up, metres, the best first; how much room it wants about it, and how much a step up or down spoils a place. */
const COMES = Object.freeze({ out: [13, 10.5, 16], room: 2.6, step: 1.3, hill: 2.4, fire: 5.5 });
/** Open ground before `prey`, in sight of them and with room for a big body: first where they look, then further and further round. */
function roomFor(prey: Flat): Flat | null {
  const s = useGameStore.getState(), floorAt = s.getMobFloor, foot = floorAt?.(prey.x, prey.z, me().y + 1.5) ?? me().y - 0.9, eyeY = foot + 1.7, yaw = s.gameCamera?.rotation.y ?? 0;
  if (!floorAt) return null;
  const floor = (x: number, z: number) => floorAt(x, z, foot + 4) ?? NaN, wall = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => (GameMethods.wallBetween?.({ x: ax, y: ay, z: az }, { x: bx, y: by, z: bz }) ?? null) !== null;
  for (const out of COMES.out) {
    for (let i = 0; i < 20; i++) {
      const a = yaw + Math.PI + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 10), x = prey.x + Math.sin(a) * out, z = prey.z + Math.cos(a) * out, y = floor(x, z);
      if (!(Math.abs(y - foot) < COMES.hill) || Math.hypot(x - HEARTH_BRAZIER.x, z - HEARTH_BRAZIER.z) < COMES.fire || wall(prey.x, eyeY, prey.z, x, y + 1.6, z)) continue;
      let clear = true;
      for (let k = 1; k < 5 && clear; k++) clear = floor(prey.x + (x - prey.x) * k / 5, prey.z + (z - prey.z) * k / 5) < eyeY + (y + 1.2 - eyeY) * k / 5;
      for (let k = 0; k < 8 && clear; k++) {
        const bx = x + Math.sin(k * Math.PI / 4) * COMES.room, bz = z + Math.cos(k * Math.PI / 4) * COMES.room;
        clear = Math.abs(floor(bx, bz) - y) < COMES.step && !wall(x, y + 1.3, z, bx, y + 1.3, bz);
      }
      if (clear) return { x, z };
    }
  }
  return null;
}

const lastNight = (b: Book) => b.marks.at(-1)?.night ?? 0;
const nightShare = (s: Pick<GameState, 'gameTime' | 'isDay'>) => (s.isDay ? 0 : ((s.gameTime % HALF_CYCLE_UNITS) + HALF_CYCLE_UNITS) % HALF_CYCLE_UNITS / HALF_CYCLE_UNITS);

/** Brighter than the hour's own edge, so that it is the nature that is seen. */
const ink = (hex: string, k: number) => new Color(hex).multiplyScalar(k);
const BRITTLE = ink('#BFF3FF', 3), RIMS = Object.fromEntries(NATURES.map((n) => [n, ink(SIGNS[n].colour, 2.1)])) as Record<Nature, Color>;
