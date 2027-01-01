// stones.ts: a choice of runes comes up out of the ground before a player who has a moment for it: three standing stones, one to take. They wait for as long as
// the player stays about, sink when a fight comes or the player goes, and come up again in the next quiet. Each player has their own, and no friend sees them.
import { create } from 'zustand';
import { mobsQuery } from '../../ecs/world.ts';
import { isHostile } from '../../combat/targeting.ts';
import { GameMethods } from '../../GameMethods.ts';
import { bossCombat } from '../../game/bossCombat.ts';
import { getStance } from '../../game/combatStance.ts';
import { deeds as feet } from '../../game/playerDeeds.ts';
import { isCalm } from '../../game/vitality.ts';
import { worldNow } from '../../game/worldClock.ts';
import { playerFight } from '../../fight/playerFight.ts';
import { getInput } from '../../input/inputState.ts';
import { isInputLive } from '../../input/inputLive.ts';
import { riding } from '../../pets/ride.ts';
import { chestInReach } from '../../game/chestBoard.ts';
import { openWaterFace } from '../../world/openWater.ts';
import { choicesNow, stirOf, type Choice, type Stir } from '../book.ts';
import { woken } from '../build.ts';
import { reshaped } from '../form.ts';
import { eye } from '../eye.ts';
import { inviteIn, invited } from '../../store/invites.ts';
import { S, me } from '../runes/kit.ts';
import { floorAt } from '../spells.ts';
import { show } from '../stage.ts';
import { sound } from '../weight.ts';
import type { Point } from '../../types/place.ts';
import { aheadOf, meant, placesFor, standAt, type Ground } from './rules.ts';

export const RISE_MS = 1150, EACH_MS = 190, SINK_MS = 700, TAKE_MS = 900;
/** A hostile this near sends them down, and none may be this near as they come. */
const FOE_M = 11, QUIET_M = 17;
/** Past this from them the player has gone on, and sooner with their back to them. */
const LEFT_M = 24, PASSED_M = 9;
/** How long it must have been quiet, and how long between one three and the next. */
const QUIET_MS = 1100, REST_MS = 3200;

export interface Stone extends Point { c: Choice; stir: Stir; had: number }
/** Those that are up: since when, since when they go down again, and which was taken. */
export const standing: { stones: readonly Stone[]; from: number; sinks: number; taken: number } = { stones: [], from: 0, sinks: 0, taken: -1 };
/** What the words on the screen show: the stone that is looked at, null for none. */
export const useStones = create<{ looked: Stone | null }>()(() => ({ looked: null }));

let quietFrom = 0, rests = 0, asked = 0, look = -1, lookFrom = 0;
/** Looked at for so long, a press is for it: one meant for a crate once took a rune that nobody had read (playtest, 31 Dec 2026). */
const READ_MS = 350;
/** Quiet for so long with no room before their eyes, they come up where there is any; but the first of all, which nobody knows to look for, never behind them. */
const SETTLES_MS = 9000;
const UP = { x: 0, y: 1, z: 0 };
const foeWithin = (p: Point, r: number) => { for (const e of mobsQuery.entities) if (isHostile(e) && !e.dyingUntil && e.health > 0 && Math.hypot(e.position.x - p.x, e.position.z - p.z) < r) return true; return false; };

const _way = { x: 0, y: 0, z: 0 };
const ground: Ground = {
  floor(x, z, y) {
    const g = floorAt(x, z, y);
    if (g === null) return null;
    const face = openWaterFace(x, g, z, (up) => (GameMethods.castWorldRay?.({ x, y: g + 0.5, z }, UP, up) ?? null) !== null);
    return face !== null && face > g ? null : g;
  },
  clear(a, b) {
    const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1;
    _way.x = (b.x - a.x) / d; _way.y = (b.y - a.y) / d; _way.z = (b.z - a.z) / d;
    return !GameMethods.castWorldRay?.(a, _way, d);
  },
  taken(x, z) { for (const e of mobsQuery.entities) if (Math.hypot(e.position.x - x, e.position.z - z) < 2.2) return true; return false; },
};

/** Something of a mission's or the road's is there to press. The pup is always about, and is no reason to wait. */
const hasOffer = () => { const o = GameMethods.mission?.offer(); return !!o && o !== 'act.pat' && o !== 'act.climb' && o !== 'act.mate' && o !== 'act.stroke' && !o.startsWith('act.little.'); };
/** In a mission's place while it goes on, and in its hall even when it is done. */
function onMission(p: Point): boolean {
  const s = S(), id = s.missionHere;
  if (!id) return false;
  return !(s.missions as Record<string, { done?: boolean } | undefined> | undefined)?.[id]?.done || !!GameMethods.castWorldRay?.(p, UP, 40);
}
/** Whether they have had a choice before. */
const chosen = (s: ReturnType<typeof S>) => Object.keys(s.runeBook.owned).length > 0;
/** Whether this is a moment for it: on their feet on open land, with nothing to fight, to hear or to watch. */
function quiet(p: Point): boolean {
  const s = S();
  return isInputLive(s, getInput().active) && !s.coach && !s.missionCard && !s.spineCard && !s.missionShot && !onMission(p) && !s.fishing && s.hearthLit !== false && !hasOffer()
    && !s.beastFormActive && !s.beastCharging && !reshaped() && !woken() && !riding() && !GameMethods.ship?.steering() && feet.grounded && !playerFight.doing
    && !(bossCombat.active && bossCombat.health > 0) && isCalm(getStance(), s.lastHurtAt, worldNow()) && !chestInReach(s.treasureChestsList, s.playerPosition) && !foeWithin(p, QUIET_M)
    && !GameMethods.telling?.() && !GameMethods.crateNear?.(true); // a choice comes when everything else has been said, and never under a hand that reaches for something
}

/** The rune's own three notes, each a little higher than the last: nothing else in the game climbs like that. */
const NOTES = [0.84, 1.06, 1.26];
function rise(p: Point, anywhere: boolean, mps: number): boolean {
  const s = S();
  s.offerRunes?.();
  const { runeBook, level } = S(), { offer } = runeBook, soles = { x: p.x, y: p.y - 0.9, z: p.z };
  if (!offer?.length) return false;
  const at = placesFor(soles, eye.dir, ground, anywhere, anywhere ? undefined : aheadOf(mps));
  if (!at) return false;
  const now = worldNow();
  const places = standAt(at, offer.length);
  standing.stones = offer.slice(0, 3).map((c, i) => ({ ...places[i], c, stir: stirOf(runeBook, c, level), had: (runeBook.owned as Record<string, number | undefined>)[c] ?? 0 }));
  standing.from = now;
  standing.sinks = 0;
  standing.taken = -1;
  sound('slam', at[1], 0.45, 30);
  if (!chosen(s)) s.addNotification?.('stones.first', 'reward');
  return true;
}
function sink() {
  if (standing.sinks || !standing.stones.length) return;
  standing.sinks = worldNow();
  setLook(-1);
  sound('slam', standing.stones[0], 0.6, 24);
}
function setLook(i: number) {
  if (i === look) return;
  look = i;
  lookFrom = worldNow();
  useStones.setState({ looked: i < 0 ? null : standing.stones[i] });
  if (i >= 0) sound('rune', standing.stones[i], 1.7 + i * 0.12, 10);
}

let rung = 0;
const was = { x: 0, z: 0, at: 0 };
/** How fast the player goes the way they look, since it was last asked. */
function goes(p: Point, now: number) {
  const dt = (now - was.at) / 1000, d = Math.hypot(eye.dir.x, eye.dir.z) || 1, v = dt > 0 && dt < 1 ? ((p.x - was.x) * eye.dir.x + (p.z - was.z) * eye.dir.z) / d / dt : 0;
  was.x = p.x; was.z = p.z; was.at = now;
  return v < 16 ? v : 0; // a journey is no run
}
const behind = (p: Point, q: Point) => (q.x - p.x) * eye.dir.x + (q.z - p.z) * eye.dir.z < 0;
/** One frame. */
export function stepStones() {
  const now = worldNow(), p = me(), s = S(), { stones } = standing;
  if (!p) return;
  if (stones.length) {
    // Each breaks the ground in its turn.
    const nth = Math.min(stones.length, 1 + Math.floor((now - standing.from) / EACH_MS));
    for (; rung < nth; rung++) { const at = stones[rung]; show('burst', 'dust', at, 520, 2.4); show('ring', 'steel', at, 620, 2); sound('rune', at, NOTES[rung], 34); sound('blockBreak', at, 0.5, 24); }
    if (standing.sinks) { if (now - standing.sinks > SINK_MS + (standing.taken < 0 ? 0 : TAKE_MS)) { standing.stones = []; rung = 0; rests = now + REST_MS; } return; }
    const mid = stones[Math.floor(stones.length / 2)];
    // Another choice was made on the page, or another save is in the world.
    if (s.runeBook.offer?.[0] !== stones[0].c || s.runeBook.offer.length < stones.length || Math.hypot(mid.x - p.x, mid.z - p.z) > (behind(p, mid) ? PASSED_M : LEFT_M) || s.isAlive === false || foeWithin(mid, FOE_M) || (bossCombat.active && bossCombat.health > 0)) { sink(); return; }
    setLook(now - standing.from > RISE_MS * 0.6 && isInputLive(s, getInput().active) && !s.beastFormActive ? meant(stones, { x: p.x, y: p.y - 0.9, z: p.z }, eye.at, eye.dir) : -1);
    return;
  }
  if (now < asked) return;
  asked = now + 250;
  const mps = goes(p, now);
  if (!choicesNow(s.runeBook, s.level) || now < rests || !quiet(p)) { quietFrom = 0; return; }
  if (!quietFrom) quietFrom = now;
  if (now - quietFrom < QUIET_MS) return;
  if (inviteIn(s)) return; // somebody new has just been asked to something else
  if (rise(p, chosen(s) && now - quietFrom > SETTLES_MS, mps)) invited(); // with no room here, a few steps on there may be
}

/** What the talk verb asks (input/talk.ts): whether a press would take a rune, and to take it. */
export const stoneDoor = {
  here: () => look >= 0 && !standing.sinks && worldNow() - lookFrom >= READ_MS,
  looked: () => (look < 0 ? null : standing.stones[look]),
  take(): boolean {
    if (!this.here()) return false;
    const it = standing.stones[look];
    standing.taken = look;
    standing.sinks = worldNow();
    setLook(-1);
    show('ring', 'steel', it, 520, 2.6);
    sound('rune', it, 0.63, 40);
    sound('rune', it, 1.26, 40);
    sound('parry', it, 0.55, 30);
    S().triggerCameraShake?.(0.8);
    S().takeRune?.(it.c);
    return true;
  },
};
export function clearStones() { standing.stones = []; standing.sinks = 0; standing.taken = -1; rung = 0; quietFrom = 0; look = -1; useStones.setState({ looked: null }); }
