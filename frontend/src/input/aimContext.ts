// What the router reads about the current aim (input/verbRouter.ts's ctx), built in one place for the click that fires a
// verb (player/keys.ts performVerb) and for the crosshair that shows which verb a click would fire (input/reticle.ts).
// Two builders would drift, and then the crosshair would promise a verb the click does not fire.
import * as THREE from 'three';
import type { GameMethods } from '../GameMethods.ts';
import type { BuildHit } from '../missions/types.ts';
import type { GameState } from '../store/gameState.ts';
import type { Point } from '../types/place.ts';
import { swingOrigin } from '../combat/swingOrigin.ts';
import { isPointInCone } from '../combat/cone.ts';
import { canPlayerDamage } from '../combat/targeting.ts';
import { mobsQuery } from '../ecs/world.ts';
import type { Mob } from '../ecs/entity.ts';
import { AT_FEET_M } from '../game/crates.ts';
import { peekStep, swingShape } from '../game/meleeString.ts';
import { weaponMoves, SWORD_MOVES } from '../game/weapons.ts';
import { bossCombat, bossHitByCone } from '../game/bossCombat.ts';
import { net } from '../net/role.ts';
import { reachesDragon } from '../arms/armsWorld.ts';
import { AIM_CONE_RANGE, AIM_CONE_ARC, type ClickAim } from './verbRouter.ts';

const BAND_M = 2.2; // the melee cone (combat/cone.ts) leaves out whatever stands further over or under the swing than this
const HALF_ARC_COS = Math.cos(AIM_CONE_ARC / 2);
const _to = new THREE.Vector3();
/** Whether the gaze is on `p`, which stands down a slope or up a wall from the player. */
function offLevel(from: Point, dir: Point, p: Point) {
  if (Math.abs(p.y - from.y) <= BAND_M) return false;
  const far = _to.subVectors(p, from).length();
  return far <= AIM_CONE_RANGE && _to.dot(dir) >= far * HALF_ARC_COS;
}
/** Whether the gaze is on `p`: on the plane for what is about level with the player, and in space for the rest. */
const inGaze = (from: Point, dir: Point, p: Point) => isPointInCone(from, dir, p, AIM_CONE_RANGE, AIM_CONE_ARC) || offLevel(from, dir, p);

/** The monsters the player looks at: for the click, the crosshair and the name over a monster (player/mirror.ts). */
export function aimedMobs(methods: Pick<typeof GameMethods, 'checkMobsInMeleeCone'>, from: Point, dir: Point): Mob[] {
  return [...methods.checkMobsInMeleeCone?.(from, dir, AIM_CONE_RANGE, AIM_CONE_ARC) ?? [], ...mobsQuery.entities.filter((e) => canPlayerDamage(e) && offLevel(from, dir, e.position))];
}

/** A blade meets a chest from this far, metres to its middle. */
const CHEST_M = 2.7;

interface Aim {
  camera: THREE.Camera;
  body: { translation(): Point };
  /** The game store's state. */
  store: Pick<GameState, 'beastFormActive' | 'equipment' | 'bossActive' | 'getBossPosition' | 'worldBlocks' | 'getMobFloor' | 'building'> & Partial<Pick<GameState, 'treasureChestsList'>>;
  methods: Pick<typeof GameMethods, 'checkMobsInMeleeCone' | 'castBuildRay' | 'mission' | 'crateNear' | 'shoulders' | 'vigil'>;
  /** performance.now(), the string's clock. */
  now: number;
  forcePlace: boolean;
  /** Whether a fight is on (a beast has come to fight whoever is about), for a press that would dig the `floor` or something that stands on it (fight/foes.ts). */
  fighting: (floor: boolean) => boolean;
}

/** The router's ctx, and the build ray's hit the terrain verbs act on. */
export function aimContext({ camera, body, store, methods, now, forcePlace, fighting }: Aim): { ctx: ClickAim; hit: BuildHit } {
  const lookDir = new THREE.Vector3();
  camera.getWorldDirection(lookDir);
  const aimDir = lookDir.clone(); // where the sight points; a swing goes along the ground
  lookDir.y = 0; lookDir.normalize();
  const playerPos = swingOrigin(body.translation(), new THREE.Vector3());

  // The very test that a swing hurts by. The reach and the arc are the ones this press would swing: the weapon's own, and the string's last blow sweeps
  // wider (game/meleeString.ts peekStep), so that a monster only it reaches is struck, and not the ground behind.
  const lightSwing = !store.beastFormActive;
  const moves = lightSwing ? weaponMoves(store.equipment?.weapon) : SWORD_MOVES;
  const { arcRad: meleeArc } = swingShape(lightSwing ? peekStep(now) : 0, moves);
  const reach = moves.reach;
  let meleeHit = (methods.checkMobsInMeleeCone?.(playerPos, lookDir, reach, meleeArc).length ?? 0) > 0;
  if (!meleeHit && store.bossActive && store.getBossPosition) {
    const bp = store.getBossPosition();
    if (bp && reachesDragon(store.getMobFloor, playerPos)) {
      meleeHit = bossCombat.active
        ? bossHitByCone(bossCombat, playerPos, lookDir, reach, meleeArc)
        : isPointInCone(playerPos, lookDir, { x: bp[0], y: bp[1], z: bp[2] }, reach, meleeArc);
    }
  }

  // A chest that lies about is nothing the build ray meets: a blow at one opens it (drops/useTreasureChests.ts strikeChest), and is no dig at the grass it stands on.
  meleeHit ||= !!store.treasureChestsList?.some(({ position: [x, y, z] }) => Math.abs(y - playerPos.y) < 2.5 && isPointInCone(playerPos, lookDir, { x, y: playerPos.y, z }, CHEST_M, Math.PI / 2.4));
  // Nor is a weapon crate that waits to be broken open (night/crateBreak.ts).
  const crate = methods.crateNear?.()?.position;
  meleeHit ||= !!crate && (Math.hypot(crate.x - playerPos.x, crate.z - playerPos.z) < AT_FEET_M || isPointInCone(playerPos, lookDir, { x: crate.x, y: playerPos.y, z: crate.z }, CHEST_M, 2.4)); // as wide as it is struck
  // Nor are the people of the land, whom no blow hurts and who answer one (game/folkAnswer.ts).
  let folkDist = Infinity;
  for (const e of mobsQuery.entities) if (e.type === 'villager' && e.health > 0 && Math.abs(e.position.y - playerPos.y) < BAND_M && isPointInCone(playerPos, lookDir, e.position, CHEST_M, Math.PI / 2.4)) folkDist = Math.min(folkDist, playerPos.distanceTo(e.position));

  let aimedMobDist = Infinity;
  for (const m of aimedMobs(methods, playerPos, aimDir)) aimedMobDist = Math.min(aimedMobDist, playerPos.distanceTo(m.position));
  if (store.bossActive && store.getBossPosition) {
    const bp = store.getBossPosition();
    if (bp && inGaze(playerPos, aimDir, { x: bp[0], y: bp[1], z: bp[2] })) {
      aimedMobDist = Math.min(aimedMobDist, Math.hypot(bp[0] - playerPos.x, bp[1] - playerPos.y, bp[2] - playerPos.z));
    }
  }

  // A friend in a friendly battle is struck as a monster is, and no more stops the build ray: without this the blow
  // aimed at them digs the ground behind, and the spell places a block there.
  for (const p of net.rivals?.() ?? []) {
    meleeHit ||= isPointInCone(playerPos, lookDir, p, reach, meleeArc);
    if (inGaze(playerPos, aimDir, p)) aimedMobDist = Math.min(aimedMobDist, playerPos.distanceTo(p));
  }

  const hit = methods.castBuildRay ? methods.castBuildRay() : null;
  // A mission's own stone, bells and doors are nothing to dig or build on, so a click at one swings or casts, as at the
  // air: the bells and the crust answer to a blow (missions/missions.ts). The place key still builds there.
  const past = !forcePlace && !!methods.mission?.aimsPast(playerPos, aimDir, hit, store.worldBlocks);
  return {
    hit,
    ctx: {
      loaded: !!methods.shoulders?.bears() || !!methods.vigil?.hand(),
      meleeHit,
      aimedMobDist,
      folkDist,
      terrainDist: hit && !past ? hit.toi : Infinity,
      chestTargeted: !!(hit && hit.chestTargeted),
      chestHasItems: !!(hit && hit.chestHasItems),
      forcePlace,
      building: store.building > 0,
      ore: !!hit?.ore,
      fighting: store.beastFormActive || fighting((hit?.normal?.y ?? 0) > 0.6),
    },
  };
}
