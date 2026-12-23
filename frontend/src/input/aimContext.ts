// What the router reads about the current aim (input/verbRouter.js's ctx), built in one place for the click that fires a
// verb (Components.jsx performVerb) and for the crosshair that shows which verb a click would fire (input/reticle.js).
// Two builders would drift, and then the crosshair would promise a verb the click does not fire.
import * as THREE from 'three';
import type { GameMethods } from '../GameMethods.ts';
import type { BuildHit } from '../missions/types.ts';
import type { GameState } from '../store/gameState.ts';
import type { Point } from '../types/place.ts';
import { swingOrigin } from '../combat/swingOrigin.js';
import { isPointInCone } from '../combat/cone.js';
import { peekStep, swingShape } from '../game/meleeString.js';
import { weaponMoves, SWORD_MOVES } from '../game/weapons.js';
import { bossCombat, bossHitByCone } from '../game/bossCombat.js';
import { net } from '../net/role.ts';
import { AIM_CONE_RANGE, AIM_CONE_ARC, type ClickAim } from './verbRouter.ts';

interface Aim {
  camera: THREE.Camera;
  body: { translation(): Point };
  /** The game store's state. */
  store: Pick<GameState, 'voidhandHeld' | 'beastFormActive' | 'equipment' | 'bossActive' | 'getBossPosition' | 'worldBlocks'>;
  methods: Pick<typeof GameMethods, 'checkMobsInMeleeCone' | 'castBuildRay' | 'mission'>;
  /** performance.now(), the string's clock. */
  now: number;
  forcePlace: boolean;
}

/** The router's ctx, and the build ray's hit the terrain verbs act on. */
export function aimContext({ camera, body, store, methods, now, forcePlace }: Aim): { ctx: ClickAim; hit: BuildHit } {
  const lookDir = new THREE.Vector3();
  camera.getWorldDirection(lookDir);
  const aimDir = lookDir.clone();              // true aim (vertical kept) for the aim cone
  lookDir.y = 0; lookDir.normalize();          // the flattened melee-arc dir (damage parity)
  const playerPos = swingOrigin(body.translation(), new THREE.Vector3()); // the swing's own apex

  // meleeHit — the EXACT live-damage test (mobs + boss). The reach and the arc are the ones this press would swing: the
  // weapon's own, and the string's finisher sweeps wider (game/meleeString.js peekStep, no side effect), so a mob only it reaches still
  // routes the click to 'attack' instead of letting the ground behind win it for 'mine'. A human light swing only.
  const lightSwing = !store.voidhandHeld && !store.beastFormActive;
  const moves = lightSwing ? weaponMoves(store.equipment?.weapon) : SWORD_MOVES;
  const { arcRad: meleeArc } = swingShape(lightSwing ? peekStep(now) : 0, moves);
  const reach = moves.reach;
  let meleeHit = false;
  if (methods.checkMobsInMeleeCone) {
    meleeHit = methods.checkMobsInMeleeCone(playerPos, lookDir, reach, meleeArc).length > 0;
  }
  if (!meleeHit && store.bossActive && store.getBossPosition) {
    const bp = store.getBossPosition();
    if (bp) {
      meleeHit = bossCombat.active
        ? bossHitByCone(bossCombat, playerPos, lookDir, reach, meleeArc)
        : isPointInCone(playerPos, lookDir, { x: bp[0], y: bp[1], z: bp[2] }, reach, meleeArc);
    }
  }

  // aimedMobDist — nearest mob/boss in the narrow aim cone (pure math; mobs have no colliders)
  let aimedMobDist = Infinity;
  if (methods.checkMobsInMeleeCone) {
    for (const m of methods.checkMobsInMeleeCone(playerPos, aimDir, AIM_CONE_RANGE, AIM_CONE_ARC)) {
      const dx = m.position.x - playerPos.x, dy = m.position.y - playerPos.y, dz = m.position.z - playerPos.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < aimedMobDist) aimedMobDist = d;
    }
  }
  if (store.bossActive && store.getBossPosition) {
    const bp = store.getBossPosition();
    if (bp && isPointInCone(playerPos, aimDir, { x: bp[0], y: bp[1], z: bp[2] }, AIM_CONE_RANGE, AIM_CONE_ARC)) {
      const dx = bp[0] - playerPos.x, dy = bp[1] - playerPos.y, dz = bp[2] - playerPos.z;
      aimedMobDist = Math.min(aimedMobDist, Math.sqrt(dx * dx + dy * dy + dz * dz));
    }
  }

  // A friend in a friendly battle is struck as a monster is, and no more stops the build ray: without this the blow
  // aimed at them digs the ground behind, and the spell places a block there.
  for (const p of net.rivals?.() ?? []) {
    meleeHit ||= isPointInCone(playerPos, lookDir, p, reach, meleeArc);
    if (isPointInCone(playerPos, aimDir, p, AIM_CONE_RANGE, AIM_CONE_ARC)) aimedMobDist = Math.min(aimedMobDist, playerPos.distanceTo(p));
  }

  const hit = methods.castBuildRay ? methods.castBuildRay() : null;
  // A mission's own stone, bells and doors are nothing to dig or build on, so a click at one swings or casts, as at the
  // air: the bells and the crust answer to a blow (missions/missions.js). The place key still builds there.
  const past = !forcePlace && !!methods.mission?.aimsPast(playerPos, aimDir, hit, store.worldBlocks);
  return {
    hit,
    ctx: {
      held: store.voidhandHeld,
      meleeHit,
      aimedMobDist,
      terrainDist: hit && !past ? hit.toi : Infinity,
      chestTargeted: !!(hit && hit.chestTargeted),
      chestHasItems: !!(hit && hit.chestHasItems),
      forcePlace,
    },
  };
}
