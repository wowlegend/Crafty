// robotEyes.ts: what the robot player (tests/robot) sees beside the store: the monsters and the people, the squad, what lies on the ground, the missions, the stars that fall, the rainbow, the storms that walk, the dragon, the ship, the trees that stand, the ore,
// what the powers have done, what the hero is about, how often they were taken out of rock, which keys the player has laid elsewhere and the world's clock. It plays the build players get, so this ships in it. It only reads: every press goes in as a key, a click
// or a touch.
import { onWanderer, rungs, wanderer, wandererLive } from './world/wandererHere.ts';
import { EVENTS, emit } from './game/eventBus.ts';
import { useBand } from './game/danceBand.ts';
import { GameMethods } from './GameMethods.ts';
import { lyingAbout } from './ecs/lying.ts';
import { alliesQuery, lootDropsQuery, mobsQuery } from './ecs/world.ts';
import { missionRuns } from './missions/live.ts';
import { bossCombat } from './game/bossCombat.js';
import { deeds } from './game/playerDeeds.ts';
import { worldNow } from './game/worldClock.js';
import type { playerFight } from './fight/playerFight.ts';
import { bindsNow } from './input/bindings.ts';
import { padPlay } from './input/gamepad.ts';
import { met } from './powers/met.ts';
import { loadedOre } from './world/caves/loadedOre.ts';
import { loadedTrees } from './world/loadedTrees.ts';

const ship = Object.freeze({ hull: () => GameMethods.ship?.hull() ?? null, aboard: () => GameMethods.ship?.aboard() ?? false });
/** The hero in a fight, or null before that code is in. By way of the controller, which is lent it: the title loads what is here, and not the fight. */
function hero() {
  const f = padPlay.fight as typeof playerFight | null;
  return f && {
    /** On their own feet and ready for one. */
    ready: f.ready, move: f.me.move?.clip ?? '', reaction: f.me.reaction?.kind ?? '', guard: f.me.guard.up, yaw: f.me.yaw, behind: f.behind, stage: f.stage, doing: f.doing, grounded: f.grounded,
    /** A Heart's own body, while it is awake. */
    body: GameMethods.powers?.body() ?? null,
    /** Whether the spells' own code is in: a press before that only chooses one. */
    powers: !!GameMethods.powers,
  };
}

const stars = () => { const sky = GameMethods.mission?.secrets.stars; return sky?.near().map((s) => ({ ...s, age: sky.age(s) })) ?? []; };

const bow = () => { const b = GameMethods.mission?.secrets.bow; return b ? { near: b.near(), shows: b.shows(), riding: b.riding() } : null; };
const gyre = () => { const g = GameMethods.mission?.secrets.gyre; return g ? { near: g.near().map((q) => ({ key: q.key, kind: q.kind, has: g.has(q), ...g.at(q) })), shows: g.shows(), whirling: g.whirling() } : null; };
/** A chest at (x, z), as a friend's page tells of one: what it is follows from the place (drops/chestFind.ts). */
const chest = (x: number, z: number) => { emit(EVENTS.chestLies, x, z, -1); };
export const robotEyes = Object.freeze({ chest, /** Whether a dance's tune is heard. */ tune: () => useBand.getState().plays, trod: () => GameMethods.scatter?.steps.shown() ?? [], stars, bow, gyre, mobs: mobsQuery, squad: alliesQuery, loot: lootDropsQuery, lying: lyingAbout, missions: missionRuns, giant: () => ({ ...wanderer.gait, walk: wanderer.walk, clock: wanderer.clock, out: wanderer.out, on: onWanderer, rungs, live: wandererLive }), pale: () => GameMethods.mission?.pale, boss: bossCombat, ship, met, trees: loadedTrees.chunks, ore: loadedOre.chunks, hero, freed: () => deeds.freed, keys: bindsNow, now: worldNow, hand: () => GameMethods.vigil?.hand() ?? null });
