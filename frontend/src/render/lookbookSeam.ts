// lookbookSeam.ts: the door by which our own scripts (scripts/visual, scripts/perf, prod-smoke) stage the shipped game for a
// picture or a measurement: the camera, the player's body and head, the hour, the weather, mobs and the dragon held in one
// moment. It opens on a `?lookbook=1` page alone, whose entry fetches this file then, and changes nothing until a script
// calls `window.__craftyLookbook`. A method no script calls is deleted.
//
// The world goes on while the camera is posed, but the Player's own frame returns early: no movement, no death, no fall. And
// the game takes the camera's place for the player's, so ground, spawns and saves go by the pose.
import { _roots, addEffect } from '@react-three/fiber';
import type { Camera } from 'three';
import type { Entity, Mob } from '../ecs/entity.ts';
import { ecs, mobsQuery } from '../ecs/world.ts';
import { WINDUP_MS } from '../game/attackTelegraph.ts';
import { cycleFraction } from '../game/dayPhase.ts';
import { ELITE_RANKS, type EliteRank } from '../game/eliteRank.ts';
import { castHazard, clearHazards, type HazardSpec } from '../game/mobHazards.ts';
import { simSeed } from '../game/simRandom.ts';
import { worldNow } from '../game/worldClock.ts';
import { GameMethods } from '../GameMethods.ts';
import { getActiveSnapshot, setActive } from '../input/inputState.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Triple } from '../types/place.ts';
import { contextLossCount, glInfo } from './glDiagnostics.ts';
import {
  DRAGON_POSES, lookbookDragonHold, lookbookPose, setLookbookDragonHold, setLookbookHandPose, setLookbookPose, type CameraPose, type DragonHold, type HandHold,
} from './lookbookState.ts';
import { skyFrameRef } from './mood.ts';
import { skyWeather } from './skyWeather.ts';
import { handNodeCount } from './viewmodel.ts';
import { trodden } from './trodden.ts';
import { holdWeather } from './weatherFront.ts';

const DEG = Math.PI / 180;
const wrap = (deg: number) => ((deg % 360) + 360) % 360;

function finite(v: unknown, name: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new TypeError(`lookbook: ${name} must be a finite number, got ${JSON.stringify(v)}`);
  return v;
}
function finite3(v: readonly number[], name: string): Triple {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite)) throw new TypeError(`lookbook: ${name} must be [x, y, z] of finite numbers, got ${JSON.stringify(v)}`);
  return [v[0], v[1], v[2]];
}
function oneOf<T extends string>(v: T, all: readonly T[], name: string): T {
  if (!all.includes(v)) throw new TypeError(`lookbook: ${name} must be one of ${all.join(', ')}, got ${JSON.stringify(v)}`);
  return v;
}

/** The compass bearing a camera faces, as the HUD's compass reads it: 0 north (-z), 90 east. */
function headingOf(camera: Camera) {
  const e = camera.matrixWorld.elements;
  return wrap(Math.atan2(-e[8], e[10]) / DEG);
}
const sunBearing = ([x, y, z]: readonly number[]) => ({ heading: wrap(Math.atan2(x, -z) / DEG), elevationDeg: Math.asin(y / Math.hypot(x, y, z)) / DEG });

type Placed = Entity & Pick<Mob, 'position'>;
const lives = (e: Entity): e is Placed => (e.health ?? 0) > 0 && !!e.position;
const isHostile = (e: Entity): e is Placed => lives(e) && !e.passive && !e.isNPC;
const hostiles = () => mobsQuery.entities.filter(isHostile);
const farFrom = (e: Placed, from: readonly number[]) => Math.hypot(e.position.x - from[0], e.position.y - from[1], e.position.z - from[2]);

const game = () => useGameStore.getState();
function camera() {
  const cam = game().gameCamera;
  if (!cam) throw new Error('lookbook: the game camera is not there yet');
  return cam;
}
function unposed(verb: string) {
  if (lookbookPose()) throw new Error(`lookbook: ${verb}() while a pose is set; clear() first`);
}
/** `ahead` metres along the eye's level forward and `side` to its right, at the feet. */
function spot(ahead: number, side: number): Triple {
  const { position: p, matrixWorld: { elements: e } } = camera(), far = Math.hypot(e[8], e[10]) || 1, fx = -e[8] / far, fz = -e[10] / far;
  return [p.x + fx * ahead - fz * side, p.y - 1.6, p.z + fz * ahead + fx * side];
}

const STAGE_MOMENTS = ['idle', 'windup', 'hit'] as const;
type Moment = typeof STAGE_MOMENTS[number];
const WINDUP_LEFT = 0.2; // of a held windup: it stands at 0.8 of its ramp
const staged: { mob: Mob; moment: Moment }[] = [];
let stopRenewing: (() => void) | null = null, holding = false;
/** The world held still through the game's own hitstop, until unstage(). */
function holdWorld() {
  if (!holding) game().triggerHitstop(600000);
  holding = true;
}
/** A hit's flash and a windup are told by the clock, so they are stamped anew at the start of every frame. */
function renew() {
  for (const { mob, moment } of staged) {
    if (moment === 'hit') mob.lastHit = performance.now();
    else if (moment === 'windup') mob.windupUntil = worldNow() + WINDUP_LEFT * (mob.windupMs || WINDUP_MS);
  }
}

const seam = {
  /** Pin the camera. A `hands` pose is the player's eye and keeps the hands. */
  pose: ({ position, lookAt, fov = 75, hands = false }: Partial<CameraPose> & Pick<CameraPose, 'position' | 'lookAt'>) => {
    setLookbookPose({ position: finite3(position, 'position'), lookAt: finite3(lookAt, 'lookAt'), fov: finite(fov, 'fov'), hands });
  },
  /** Hand the camera back to the player. */
  clear: () => setLookbookPose(null),
  /** Set the hour as a share of the day from dawn: 0.25 noon, 0.5 dusk, 0.75 midnight. The clock itself does not run, so no night is counted. */
  setCycle: (cycle: number) => {
    game().setTimeOfDay((((finite(cycle, 'cycle') + 0.25) % 1) + 1) % 1);
    return cycleFraction(game().gameTime);
  },
  /** Hold one kind of weather (game/weather.ts WEATHER), or give it back to the world's own plan with null. */
  weather: (kind: Parameters<typeof holdWeather>[0]) => { holdWeather(kind); return skyWeather.held; },
  /** Pin the quality for as long as the page lives: a slow machine would step it down to a look the player's device never draws. */
  pinTier: (tier: 'low' | 'med' | 'high') => {
    useGameStore.setState({ qualityTier: oneOf(tier, ['low', 'med', 'high'], 'tier'), setQualityTier: () => {}, pictureHeld: true });
    return game().qualityTier;
  },
  /** Snow or sand trodden by a crowd, `wide` metres round (x, z). */
  tread: (x: number, z: number, wide = 20) => {
    for (let i = 0; i < 900; i++) { const a = i * 2.4, r = wide * Math.sqrt(i / 900); trodden.press({ x: x + Math.sin(a) * r, z: z + Math.cos(a) * r, fx: Math.sin(i), fz: Math.cos(i), long: 0.2, wide: 0.2, deep: 1, foot: 'boot' }); }
  },
  /** Make the controls live without pointer lock, which a headless browser refuses. */
  play: () => { setActive(true); return getActiveSnapshot(); },
  /** Put the player's body somewhere, at rest. */
  stand: ({ position }: { position: readonly number[] }) => {
    unposed('stand');
    const [x, y, z] = finite3(position, 'position'), body = game().playerRigidBodyRef?.current;
    if (!body) throw new Error('lookbook: stand() before the player body exists');
    body.setTranslation({ x, y, z }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  },
  /** Turn the player's head to a compass bearing and a pitch (up is positive), in degrees. */
  look: ({ heading, pitch = 0 }: { heading: number; pitch?: number }) => {
    unposed('look');
    const cam = camera();
    cam.rotation.order = 'YXZ';
    cam.rotation.set(Math.max(-85, Math.min(85, finite(pitch, 'pitch'))) * DEG, -finite(heading, 'heading') * DEG, 0);
    cam.updateMatrixWorld();
  },
  /** Put a weapon in the hand by the bag's name for it, or the wand with null. */
  hold: (weapon: ReturnType<typeof useGameStore.getState>['equipment']['weapon']) => {
    useGameStore.setState({ equipment: { ...game().equipment, weapon } });
  },
  /** Hold the hands in a pose, or let their own clock drive them again with null. */
  handPose: (p: HandHold | null) => setLookbookHandPose(p),
  /** Take away the living hostiles within `radius` metres of the eye, with no kill, XP or loot; answers how many. */
  clearHostiles: ({ radius = 12 } = {}) => {
    const from = camera().position.toArray(), doomed = hostiles().filter((e) => farFrom(e, from) <= radius);
    for (const e of doomed) ecs.remove(e);
    return doomed.length;
  },
  /** Wake the dragon and hold it in a pose at `position`, else over its lair, whose ground must be there; `{ pose: null }` lets it fight. */
  dragon: ({ pose, position }: { pose: DragonHold | null; position?: readonly number[] }) => {
    const wake = game().lookbookSpawnDragon;
    if (pose === null) { setLookbookDragonHold(null); return null; }
    oneOf(pose, DRAGON_POSES, 'dragon pose');
    if (!wake) throw new Error('lookbook: the dragon is not there yet');
    const woke = wake({ position: position && finite3(position, 'position') });
    setLookbookDragonHold(pose);
    return woke;
  },
  /** The ground's height at a place, or null where it is not loaded. */
  groundAt: ({ x, z }: { x: number; z: number }) => game().getMobGroundLevel?.(finite(x, 'x'), finite(z, 'z')) ?? null,
  /** Every living mob. */
  mobs: () => mobsQuery.entities.filter(lives).map((e) => ({
    id: e.id, type: e.type, hostile: isHostile(e), npc: e.isNPC ? String(e.npcName ?? e.type) : null, position: [e.position.x, e.position.y, e.position.z],
  })),
  /** Every living hostile back to `health`, so that a measured fight keeps the same bodies from its first frame to its last. */
  mend: (health = 590) => { for (const e of hostiles()) e.health = e.maxHealth = health; },
  /** Put a mob `distance` metres ahead on the floor, facing the eye turned by `yawDeg`, and hold the world at one moment of it, until unstage(). */
  stage: ({ type, distance = 3, moment = 'idle', yawDeg = 0, side = 0, elite = null }: { type: string; distance?: number; moment?: Moment; yawDeg?: number; side?: number; elite?: EliteRank | null }) => {
    oneOf(moment, STAGE_MOMENTS, 'stage moment');
    if (elite !== null) oneOf(elite, Object.keys(ELITE_RANKS) as EliteRank[], 'stage elite');
    const eye = camera().position, [x, feet, z] = spot(distance, side), y = game().getMobFloor?.(x, z, feet);
    if (typeof y !== 'number') throw new Error(`lookbook: stage() found no ground at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    const before = new Set<Entity>(mobsQuery.entities);
    if (!game().spawnMob?.(x, z, type, y)) throw new TypeError(`lookbook: the spawner refused the type ${JSON.stringify(type)}`);
    const mob = mobsQuery.entities.find((m) => !before.has(m)) as Mob;
    if (elite) mob.elite = elite; // before it is drawn: its crest, banner or crown
    mob.rotation = Math.atan2(eye.x - x, eye.z - z) + yawDeg * DEG;
    mob.snapSync = true; // a held world takes no step toward it
    holdWorld();
    staged.push({ mob, moment });
    renew();
    stopRenewing ??= addEffect(renew);
    return { id: mob.id, position: [mob.position.x, mob.position.y, mob.position.z] };
  },
  /** Put a monster's mark or fire (game/mobHazards.ts) `ahead` metres off, played on to `at` ms, and hold the world there until unstage(). It is thrown
   *  from `back` metres beyond. Several share a frame, each played on by its own `at`: the furthest along first. */
  hazard: ({ ahead = 7, side = 0, back = 9, at = 0, ...h }: Omit<HazardSpec, 'x' | 'y' | 'z' | 'from'> & { ahead?: number; side?: number; back?: number; at?: number }) => {
    const [x, y, z] = spot(ahead, side), [fx, feet, fz] = spot(ahead + back, side);
    holdWorld();
    const made = castHazard({ x, y, z, from: [fx, (game().getMobFloor?.(fx, fz, feet) ?? feet) + (h.kind === 'lob' ? 1.8 : 0), fz], ...h });
    GameMethods.runHazards?.(at);
    return made && { id: made.id, y: made.y, age: made.age };
  },
  /** Take away what was staged and let the world go. */
  unstage: () => {
    clearHazards();
    for (const { mob } of staged.splice(0)) ecs.remove(mob);
    stopRenewing?.();
    stopRenewing = null;
    if (holding) useGameStore.setState({ hitstopUntil: Math.min(game().hitstopUntil, performance.now()) });
    holding = false;
  },
  /** The live scene, camera and renderer. */
  three: () => {
    const cam = game().gameCamera, root = [..._roots.values()].map((r) => r.store.getState()).find((x) => x.camera === cam);
    return root ? { scene: root.scene, camera: cam, gl: root.gl } : null;
  },
  /** What a script writes down beside a shot, and waits on. */
  info: () => {
    const s = game(), cam = s.gameCamera, body = s.playerRigidBodyRef?.current?.translation();
    const eye = cam?.position.toArray() ?? null, near = eye && hostiles().map((e) => farFrom(e, eye));
    return {
      active: getActiveSnapshot(), seed: simSeed(), cycle: cycleFraction(s.gameTime),
      isAlive: s.isAlive, health: s.playerHealth, tier: s.qualityTier, frameCap: s.frameCap,
      contextLosses: contextLossCount(), gl: glInfo(),
      pose: lookbookPose(),
      worldBuilt: s.isSpawnChunkLoaded && s.worldDrawn, chunks: [...(s.getGeneratedChunks?.() ?? [])],
      body: body ? [body.x, body.y, body.z] : null, eye,
      heading: cam ? headingOf(cam) : null, pitch: cam ? cam.rotation.x / DEG : null,
      handNodes: handNodeCount(), // 0 while the hands are hidden
      hostiles: near && { nearestM: near.length ? Math.min(...near) : null, within8m: near.filter((d) => d <= 8).length },
      sun: sunBearing(skyFrameRef.current.sunDir),
      key: [...skyFrameRef.current.keyDir], // toward the light: the sun by day, the moon by night
      dragon: { active: s.bossActive, hold: lookbookDragonHold(), position: s.getBossPosition?.() ?? null },
    };
  },
};

export function installLookbook() {
  (window as { __craftyLookbook?: typeof seam }).__craftyLookbook = seam;
}
