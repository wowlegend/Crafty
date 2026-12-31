// place.ts: where the player stands when they did not walk there: a new world, a loaded one, a fall and the rise from it, a fall out of
// the world, a body the rock closed on. What is decided is game/spawnPlacement.ts's, game/formFit.ts's and game/stuckInRock.ts's.
import * as THREE from 'three';
import { GameMethods } from '../GameMethods.ts';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { playerFight } from '../fight/playerFight.ts';
import { resetStance } from '../game/combatStance.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { fitLoadedSpot } from '../game/formFit.ts';
import { cancelHeavy } from '../game/heavyAttack.ts';
import { moveKinematic, placeBody } from '../game/kinematicMove.ts';
import { litLights } from '../game/lights.ts';
import { applyGravity } from '../game/locomotion.ts';
import { endString } from '../game/meleeString.ts';
import { RESUME_PROBE_MAX_SEC, SPAWN_FREEZE_Y, SPAWN_PROBE_MAX_SEC, anchorGround, followBlindDrop, isVoidFall, resolveResumeSpawn, resolveSpawnGround, respawnAnchor, resumeBesideEmptyColumn, resumeColumnProbe, returnToSpawn, riseGround, spawnHold, spawnSpot } from '../game/spawnPlacement.ts';
import { lightOf } from '../game/vigil.ts';
import { deeds } from '../game/playerDeeds.ts';
import { stuckInRock } from '../game/stuckInRock.ts';
import { sceneAbout } from '../missions/solid.ts';
import { net } from '../net/company.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { resetTravel } from '../travel/travel.ts';
import type { Flat, Point, SavedSpot } from '../types/place.ts';
import { surfaceBlockAt } from '../world/climate.ts';
import { HEARTH_BRAZIER } from '../world/homeAnchor.ts';
import { endDodge } from './dodge.ts';
import { unindexed, waterAt } from './probe.ts';
import { STOPPED, type Frame, type Self } from './self.ts';

const STILL = { x: 0, y: 0, z: 0 };
/** Whoever falls out of the world twice in this long is stood at home, seconds. */
const AGAIN_SEC = 20;
/** How deep under the water's face the back of one who floats there lies, metres. */
const FLOATS_M = 0.25;
const eyeOver = (p: Self, at: Point) => { p.camera.position.set(at.x, at.y + EYE_HEIGHT_M, at.z); };

/** A death or a fall out of the world: no run, fall, shove, roll or flight goes on where the player rises. */
function dropMotion(p: Self) {
  p.velocityY = 0;
  p.knockback.set(0, 0, 0);
  p.planar = STOPPED;
  if (p.dodge.isActive) endDodge(p);
  resetTravel(p.travel);
}

/** The dead come down to whatever is under them: a blow may find its player in a leap, under the kite, on a line or a ladder. In water they float.
 *  `fell` is how fast they came the frame before, and the answer how fast they come now. */
function comeDown(p: Self, { body, dt }: Frame, fell: number): number {
  const collider = body.collider(0), { ship } = GameMethods, deck = ship?.footing(), at = body.translation();
  if (!collider || !(dt > 0) || isVoidFall(at.y)) return 0;
  const speed = applyGravity(Math.min(0, fell), 1, dt), y = speed * dt;
  if (deck) { ship!.move({ x: 0, y, z: 0 }, p.world, body); return ship!.footing()?.grounded ? 0 : speed; }
  const face = waterAt(p, at);
  if (!p.controller || face !== null && at.y - collider.halfHeight() - collider.radius() < face - FLOATS_M) return 0;
  const asked = y + body.nextTranslation().y - at.y;
  const moved = moveKinematic(body, p.controller, collider, { x: 0, y, z: 0 }, p.others, unindexed(), p.rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, 'aloft');
  return moved.y > asked * 0.3 ? 0 : speed;
}

/** The dead lie where they fell, and nothing of the fight goes on over their rise. Every dead frame: the blow that killed shoves after it has. */
export function lieDead(p: Self, f: Frame) {
  const { body } = f, fell = p.velocityY;
  p.fellAt ??= { ...body.translation() };
  cancelHeavy();
  endString();
  p.blows.length = 0; // and a heavy blade still on its way down
  resetStance();
  playerFight.guard(false); playerFight.hand.forget(); playerFight.afoot(false); // nor the blow that killed, half felt
  playerFight.doing = 'fallen';
  dropMotion(p);
  p.velocityY = comeDown(p, f, fell);
  p.formCam.active = false;
  p.afoot = playerFight.able; // seen lying there, whatever body the blow found them in
  body.setLinvel(STILL, true);
  const at = body.nextTranslation(), eye = p.camera.position;
  eye.x = THREE.MathUtils.lerp(eye.x, at.x, 0.85);
  eye.y = THREE.MathUtils.lerp(eye.y, at.y + EYE_HEIGHT_M, 0.85);
  eye.z = THREE.MathUtils.lerp(eye.z, at.z, 0.85);
}

/** Where the night is held nobody rises in the dark: a lamp lit when the fire was greater may stand far outside its light now. */
const inTheLight = (at: Flat) => { const { vigil, hearthFlame, isDay } = useGameStore.getState(); return !vigil || Math.hypot(at.x - HEARTH_BRAZIER.x, at.z - HEARTH_BRAZIER.z) < lightOf(vigil.step, hearthFlame, isDay); };

/** Where one who fell at `fell` rises: the door of the mission they fell in, or the lit light nearest there, or, where that is the Hearth and they have the pup to bring to it, a little way back. Null is home, and so it always is among
 *  strangers: a page does not know whose a lantern is, and one may stand at the foot of a pit. */
export const risesAt = (fell: Point) => {
  const { mission } = GameMethods;
  return net.common ? null : mission?.riseAt(fell) ?? respawnAnchor(fell.x, fell.z, litLights(useGameStore.getState()).filter(inTheLight)) ?? mission?.riseLate?.(fell) ?? null;
};

/** The same place as a spot a save can hold, for whoever closes the page while they lie there: half a metre over its floor, since a load
 *  stands them on the nearest clear one. Null for home. */
export function wakesAt(fell: Point): SavedSpot | null {
  const at = risesAt(fell);
  return at && { x: at.x, y: (at.y ?? surfaceBlockAt(at.x, at.z).groundY + 0.5) + 1.45, z: at.z, stood: true };
}

/** The fallen rise: where they lie, when a friend helped them up, or at a light. The chunks that load follow the camera, so it goes there with the body. */
export function rise(p: Self) {
  const body = p.body.current, fell = p.fellAt ?? body?.translation();
  p.fellAt = null;
  if (useGameStore.getState().liftedUp) return; // by a friend's hand, where they lie
  const light = fell ? risesAt(fell) : null;
  if (fell && light?.kind === 'mission') GameMethods.mission?.rose?.(fell);
  // A light that names no floor, a shrine or a mended place, stands on the land.
  const anchor = light && { ...light, y: light.y ?? surfaceBlockAt(light.x, light.z).groundY };
  returnToSpawn(p.world, body, p.camera, EYE_HEIGHT_M, p.spawn, anchor);
  // The siege about that light routs (night/siegeRun.ts), so the rise is not among the mobs that made the fall.
  if (anchor) emit(EVENTS.risen, anchor.kind, anchor.x, anchor.z);
}

/** Stand the body at `at`, its collider with it: the next frame's sweep starts from there and not from where it was held. */
function standAt(p: Self, { body }: Frame, at: Point) {
  placeBody(p.world, body, { x: at.x, y: at.y, z: at.z });
  body.setLinvel(STILL, true);
  eyeOver(p, at);
  p.stood = null; // till they stand there
}
const hold = ({ body }: Frame, at: Point) => { body.setTranslation(at, true); body.setLinvel(STILL, true); };

/** Whether this frame is spent on standing the player somewhere, or on waiting for ground to stand them on. */
export function place(p: Self, f: Frame): boolean {
  if (p.spawn.placed.current && isVoidFall(f.at.y)) {
    // Back where they last stood, once there is ground again (resume); home where they fell through that a moment ago.
    const at = p.stood, now = performance.now() / 1000, again = now - p.fellOutAt < AGAIN_SEC;
    console.warn(`Player fell out of the world at ${f.at.x.toFixed(1)}, ${f.at.z.toFixed(1)}; stood ${at && !again ? 'back where they were' : 'at home'}.`);
    p.fellOutAt = now;
    if (at && !again) { useGameStore.setState({ resumeSpawn: { ...at } }); standAt(p, f, at); } else returnToSpawn(p.world, f.body, p.camera, EYE_HEIGHT_M, p.spawn);
    dropMotion(p);
    return true;
  }
  if (!p.worldBuilt) {
    resetTravel(p.travel);
    p.under = false;
    hold(f, { x: 0, y: SPAWN_FREEZE_Y, z: 0 });
    return true;
  }
  if (!p.spawn.placed.current || useGameStore.getState().resumeSpawn) {
    resetTravel(p.travel); // a load in flight lands on its feet
    p.under = false; // and one under water, or a rise from a death there, waits in the air
    if (!resume(p, f)) spawn(p, f);
    return true;
  }
  return freeFromRock(p, f);
}

const FLOOR_M = 2;
/** A body stands with its middle past the edge of what holds it: the floor is asked for under all of it. */
const UNDER: readonly (readonly [x: number, z: number])[] = [[0, 0], [0.38, 0], [-0.38, 0], [0, 0.38], [0, -0.38]];
/** Whether what the player stood on there is still to come. The village, the old stones and a mission's rooms are made solid seconds after
 *  the land, and a player stood on a roof before that fell through where it would be. One that never comes is waited for no longer. */
function floorToCome({ world, rapier, floorWait, others }: Self, { body, dt }: Frame, r: SavedSpot) {
  if (!r.stood || floorWait + dt >= RESUME_PROBE_MAX_SEC) return false;
  return !UNDER.some(([x, z]) => world.castRay(new rapier.Ray({ x: r.x + x, y: r.y, z: r.z + z }, { x: 0, y: -1, z: 0 }), FLOOR_M, true, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, body, others));
}

/**
 * A loaded save stands the player where they were saved, once that column's colliders exist; a load in play comes here too, and the body
 * is held until the new world's column is in. The camera waits there with it, for the chunks that load follow it. Until the old world's
 * wipe has committed (store worldReloading) the ground is not asked. On a mission's ground its scene is waited for too. False where there is no
 * such spot to go to.
 */
function resume(p: Self, f: Frame): boolean {
  const store = useGameStore.getState(), r = store.resumeSpawn;
  if (!r) return false;
  const probe = store.worldReloading ? null : store.getMobGroundLevel;
  // Which chunks have answered is the placed-cell registry's to say: Terrain.tsx tells it of each chunk mesh that lands.
  const answered = GameMethods.placedCells?.answered;
  const probeY = probe ? resumeColumnProbe(probe, answered, r) : null;
  // A saved column with nothing in it, once its chunks have answered: the spot beside it.
  const beside = probe && !Number.isFinite(probeY) ? resumeBesideEmptyColumn(probe, answered, r) : null;
  const found = resolveResumeSpawn(r, probeY, p.resumeWait, f.dt, beside);
  const waits = !!found.place && awaitsScene(p, r, f.dt), floorless = !!found.place && !waits && !beside && floorToCome(p, f, r);
  if (found.hold || waits || floorless) {
    if (found.hold) p.resumeWait += f.dt;
    if (floorless) p.floorWait += f.dt;
    hold(f, { x: r.x, y: r.y, z: r.z });
    eyeOver(p, r);
    return true;
  }
  useGameStore.setState({ resumeSpawn: null }); // once: placed, or given up for home below
  p.resumeWait = p.floorWait = 0;
  p.scene = { waited: 0, stood: 0 };
  if (found.place) {
    // A save on disk can hold a spot in a wall or under the ground (the old Save button's rounded camera): the nearest clear one.
    // In the shape they have: a beast's outlives a fall out of the world.
    const c = f.body.collider(0), shape = { halfHeight: c.halfHeight(), radius: c.radius() };
    standAt(p, f, fitLoadedSpot(p.world, p.rapier, f.body, found.place, store.getMobGroundLevel, { unindexed: unindexed(), shape }));
    p.spawn.placed.current = true;
  } else returnToSpawn(p.world, f.body, p.camera, EYE_HEIGHT_M, p.spawn); // its ground never came: home, its whole wait again
  return true;
}

/** The longest a load is held for a mission's scene, and how long after it stands, for the world to have stepped with it: seconds. */
const SCENE_WAIT_MAX_SEC = 10, SCENE_SETTLES_SEC = 0.15;
/** Whether what a mission stands about the saved spot is still to come, which may be the very thing the player stood on. */
function awaitsScene({ scene }: Self, at: Point, dt: number): boolean {
  const stands = useGameStore.getState().journey ? null : sceneAbout(at); // the light sets a traveller down on the land
  if (stands === null || (stands && !scene.waited) || (scene.waited += dt) > SCENE_WAIT_MAX_SEC) return false;
  scene.stood = stands ? scene.stood + dt : 0;
  return scene.stood < SCENE_SETTLES_SEC;
}

/**
 * Home, or beside the light a rise is at. The ground is what a ray meets in the four columns the body stands across, built or grown alike
 * (the placed blocks' own record counts a mined cell as ground, and stood the player inside it), waited for a while. A wait that ran out
 * stands on the nearest ground that answers, before any blind drop, clear of every column the body reaches in the shape it has now: a
 * beast form outlives the fall out of the world.
 */
function spawn(p: Self, f: Frame) {
  const { getMobGroundLevel, getMobFloor } = useGameStore.getState(), anchor = p.spawn.anchor.current;
  const probe = riseGround(anchor, getMobGroundLevel, getMobFloor);
  const ground = probe ? anchorGround(probe, anchor) : null;
  const found = resolveSpawnGround(ground ? ground.y : null, p.spawn.probeWait.current, !!probe, f.dt);
  if (found.incFails) p.spawn.probeWait.current += f.dt;
  if (found.retry) { hold(f, spawnHold(anchor)); return; }
  const capsule = f.body.collider(0);
  const at = spawnSpot(found, probe, { halfHeight: capsule.halfHeight(), radius: capsule.radius() }, anchor ? (ground || anchor) : undefined);
  standAt(p, f, at);
  p.spawn.placed.current = true;
  p.spawn.anchor.current = null; // spent: the next spawn without a light is home
  if (at.blind) Object.assign(p.blindFollow, { left: SPAWN_PROBE_MAX_SEC, anchor }); // dropped over ground that never answered: followed as long again
}

/** A body left in the rock is stood clear where it is, never sent home: after a blind drop, on that column's ground once it answers;
 *  anywhere else, once its middle has read solid for a fifth of a second. */
function freeFromRock(p: Self, f: Frame): boolean {
  const { getMobGroundLevel, getMobFloor } = useGameStore.getState(), follow = p.blindFollow;
  let at: (Point & { by?: string }) | null = null;
  if (follow.left > 0) {
    const c = f.body.collider(0);
    const probe = riseGround(follow.anchor, getMobGroundLevel, getMobFloor), ground = probe ? anchorGround(probe, follow.anchor) : null;
    const y = followBlindDrop(follow, ground ? ground.y : null, f.at, c.halfHeight() + c.radius(), f.dt, spawnHold(follow.anchor));
    if (ground && y !== null) at = { x: ground.x, y, z: ground.z };
  }
  // The cells it reads are the land's: on a deck that moves (game/movingGround.ts) they are nothing to go by.
  if (!at && !p.travel.ride.on && getMobGroundLevel) at = stuckInRock(p.stuckWatch, p.world, p.rapier, f.body, f.dt, getMobGroundLevel, unindexed());
  if (!at) return false;
  // The fit's last resort stands the body on its column's top through whatever rock is over it: said apart.
  console.warn(at.by === 'column' ? 'Player was in the rock; stood on its column\'s top, through the rock over it.' : 'Player was in the rock; stood clear where they were.');
  standAt(p, f, at);
  p.velocityY = 0;
  deeds.freed += 1;
  return true;
}
