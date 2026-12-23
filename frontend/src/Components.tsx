import React, { useRef, useEffect, useState, useCallback, useSyncExternalStore, lazy, Suspense } from 'react';
import { useFrame, useThree, type RootState } from '@react-three/fiber';
import { GameMethods } from './GameMethods.ts';
import * as THREE from 'three';
import { solveMeleeDamage } from './utils/combat.ts';
import { bound, canBind } from './game/allegiance.ts';
import { getWeaponBaseDamage } from './game/equipment.ts';
import { worldTimeScale } from './game/hitstop.ts';
import { isWorldFrozen, realDelta, worldDelta, worldNow, playNow, isWorldPaused } from './game/worldClock.ts';
import { BEAST_FORMS, BASE_CAPSULE, elementForSpell, resolveFormMelee, formMeleeCooldownMult, formLocomotion } from './game/beasts.ts';
import { formHasRoom, enterFormFitted, restoreBaseFitted, fitLoadedSpot } from './game/formFit.ts';
import { refuseFormSwap, cutTransformCam } from './game/formRefusal.ts';
import { makeTransformState, decideTransform } from './game/beastTransform.ts';
import { canAfford, ROAR_COST, GRAB_COST, SNARE_COST, FUSE_COST, IMBUE_COST } from './game/ember.ts';
import { TRANSFORM_CAM_SEC, transformCamPose, advanceTransformCam, heldBlend, heldPose, revealPullIn, sweepStart, BOOM_AIM_Y, BOOM_DIST_M, BOOM_WALL_GAP_M } from './game/transformCam.ts';
import { setPlayerPoint, clearPlayerPoint } from './game/playerPoint.ts';
import { markFollowView } from './render/followView.ts';
import { PanelBoundary } from './ui/panels/lazyPanels.ts';
// The beast's body is its own chunk, out of the boot download: the player's mount fetches it, long before a first
// transform can show it, and a failed fetch costs the form's look, not the form.
// The thrown block's and the snare's flights: powers a player earns, so they come behind the first frame.
const HurlSystem = lazy(() => import('./world/HurlSystem.tsx').then((m) => ({ default: m.HurlSystem })));
const SnareTetherSystem = lazy(() => import('./world/SnareTetherSystem.tsx').then((m) => ({ default: m.SnareTetherSystem })));
const FightHero = lazy(() => import('./fight/FightHero.tsx'));
const BeastAvatar = lazy(() => import('./render/BeastAvatar.tsx').then((m) => ({ default: m.BeastAvatar })));
import { StableMagicHands } from './render/playerRender.tsx';
import { ViewmodelLayer } from './render/ViewmodelLayer.tsx';
import { makeVoidhandState, decideVoidhand, PHANTOM_BLOCK_COLORS } from './game/voidhand.ts';
import { buildCooldownMirror } from './game/cooldownMirror.ts';
import { footstepTypeAt } from './world/climate.ts';
import { EVENTS, emit } from './game/eventBus.ts';
import { resolveSpawnGround, resolveResumeSpawn, resumeColumnProbe, resumeBesideEmptyColumn, spawnSpot, anchorGround, spawnHold, respawnAnchor, isVoidFall, returnToSpawn, followBlindDrop, SPAWN_FREEZE_Y, SPAWN_PROBE_MAX_SEC } from './game/spawnPlacement.ts';
import { litLights } from './game/lights.ts';
import { makeStuckWatch, stuckInRock } from './game/stuckInRock.ts';
import { isSwimming, isDiving, divesNow, swimVelocity, openWaterVelocity, SWIM_SPEED } from './game/swim.ts';
import { openWaterFace, sayHowToSwim } from './world/openWater.ts';
import { SEA_LEVEL } from './world/oceanProfile.ts';
import { moveSpeed, jumpVelocity, applyGravity, moveVector, VAULT_VELOCITY, GLUE_VELOCITY } from './game/locomotion.ts';
import { coyoteOk, bufferOk, COYOTE_TIME, JUMP_BUFFER } from './game/gameFeel.ts';
import { dodgeDirection, dodgeSpeed, isDodgeInvincible } from './game/dodge.ts';
import { applyPerfectDodge, PERFECT_HITSTOP_MS } from './game/perfectDodge.ts';
import { withBossTarget } from './game/bossCombat.ts';
import { HEARTH_BRAZIER } from './world/homeAnchor.ts';
import { cancelHeavy, heavyWalkMult, isHeavyReady, isHeavyHeld, meleeRefusal } from './game/heavyAttack.ts';
import { weaponMoves, SWORD_MOVES } from './game/weapons.ts';
import { landStrike, landNova, blowsOf } from './arms/strike.ts';
import { deeds, noteSwing } from './game/playerDeeds.ts';
import { FIGHT_ON, playerFight } from './fight/playerFight.ts';
import { Follow } from './fight/follow.ts';
import { padPlay } from './input/gamepad.ts';
import { padHeld } from './input/pad.ts';
import { eyeIs } from './render/playerEye.ts';
import { aheadOnScreen, fightLook, seeFight, skipFight, unseeFight } from './fight/fightView.ts';
import { otherView } from './fight/viewPick.ts';
import { HERO_SPELL } from './fight/heroLife.ts';
import { gateSwing, takeBufferedSwing, cancelIntoDodge, endString, stringWalkMult, swingShape, slashSweep, SWING_COOLDOWN_MS } from './game/meleeString.ts';
import { stanceFrame, stanceWalk, dodgeBurst, resetStance } from './game/combatStance.ts';
import { makeKick, addKick, stepKick, KICK_PROFILES, localToWorldKick, hurtKick } from './game/cameraKick.ts';
import { isNewHit } from './game/hurtFeel.ts';
import { shakeOffset, SHAKE_WEIGHT_MAX } from './game/trauma.ts';
import { shakeTrauma, shakeDir, decayShake } from './game/cameraShakeChannel.ts';
import { makeSoulbindState, decideSoulbind, SNARE_CHANNEL_SEC, makeFuseState, decideFuse, FUSE_CHANNEL_SEC } from './game/soulbind.ts';
import { makeImbueState, decideImbue, KIND_BY_SPELL } from './game/elemancer.ts';
import { armImbueCast, consumeImbueCast } from './game/elemancerChannel.ts';

// Whether the ember bar holds `cost` now. Each Aspect verb reads the bar live, never from a store snapshot taken earlier
// in the frame: the verbs ticked before it on this frame may already have spent from the one bar.
const barPays = (cost: number) => canAfford(useGameStore.getState().ember, cost);

// music-motif v2: the stinger rarity guards (a stinger repeats no sooner than this)
const MOTIF_COOLDOWN_SEC = 10;
// The held view's ease toward its boom, per second (W3-A B1): fast enough that the boom reads as fixed to the avatar.
const HELD_DAMP_PER_S = 25;

// The ball the third-person cameras sweep for rock, made on first use (Rapier's classes exist once its module loads).
const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 };
const STILL = { x: 0, y: 0, z: 0 };
const NO_KEYS = Object.freeze({});
const STOPPED = Object.freeze({ x: 0, z: 0 });
const _look = new THREE.Vector3();
const STROKE_S = 0.85;
const UP = { x: 0, y: 1, z: 0 };
let camBall: Rapier.Ball | null = null;
/**
 * How far a ball of BOOM_WALL_GAP_M goes from `from` along the unit `dir`, up to `len` metres, before it meets rock,
 * or null for none: a camera placed there stands that far from rock every way, so a glancing wall cannot slip inside the
 * near plane as a ray's hit could. Dynamic bodies and the player's own are not rock. stopAtPenetration false: a start
 * already within the clearance of a wall the sweep moves away from does not stop it.
 */
type Sees = (collider: Rapier.Collider) => boolean;
function sweepCamera(world: Rapier.World, rapier: typeof Rapier, from: Point, dir: Point, len: number, body: RapierRigidBody | undefined, filter: Sees, unindexed: readonly Rapier.Collider[] | undefined): number | null {
  camBall ||= new rapier.Ball(BOOM_WALL_GAP_M);
  const hit = world.castShape(from, UPRIGHT, dir, camBall, 0, len, false, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC,
    undefined, undefined, body, filter);
  let toi = hit ? hit.time_of_impact : null;
  // Colliders made since the last world step (a placed cell, a rebuilt chunk) are not in the query index yet.
  if (unindexed) {
    for (const other of unindexed) {
      if (!other.isValid()) continue;
      const u = other.castShape(STILL, camBall, from, UPRIGHT, dir, 0, len, false);
      if (u && (toi === null || u.time_of_impact < toi)) toi = u.time_of_impact;
    }
  }
  return toi;
}
/** The height of the water in the column at `p`: a mission room's, or the sea's and the rivers' where no rock roofs them; null for none. */
const waterAt = (world: Rapier.World, rapier: typeof Rapier, p: Point, body: RapierRigidBody | undefined, filter: Sees) => GameMethods.mission?.waterFace(p.x, p.y, p.z) ?? openWaterFace(p.x, p.y, p.z,
  (up) => !!world.castRay(new rapier.Ray(p, UP), up, true, rapier.QueryFilterFlags.ONLY_FIXED, undefined, undefined, body, filter));
let _lastWildheartMotif = -Infinity;
let _lastVoidhandMotif = -Infinity;
import { ecs, alliesQuery, mobsQuery } from './ecs/world.ts';
import { writeSnareState, clearSnareState, fireBindCeremony } from './game/snareChannel.ts';
import { lookupHybrid, applyFusion, fuseKey, FUSE_RADIUS } from './game/hybrids.ts';
import { requestHurl, requestSlam } from './game/hurlChannel.ts';
import { phantomWorldPos } from './world/PhantomBlockSystem.tsx';
import { PhantomBlockSystem } from './world/PhantomBlockSystem.tsx';
import { SquadAISystem } from './world/SquadAISystem.tsx';
import { ElementZoneSystem } from './world/ElementZoneSystem.tsx';
import { swingOrigin, steadyEye, EYE_HEIGHT_M, EYE_BOB_M } from './combat/swingOrigin.ts';
import { moveKinematic, placeBody, CONTROLLER_OFFSET } from './game/kinematicMove.ts';
import { groundUnder, MAX_SLOPE_CLIMB_RAD, HAUL_OUT_RAD, HAUL_OUT_S } from './game/grounding.ts';
import { routeMouseVerb, routeUse } from './input/verbRouter.ts';
import { aimContext, aimedMobs } from './input/aimContext.ts';
import { stepCarriers, noteRide, rideTurn, rideDue } from './game/movingGround.ts';
import { reticleState, setReticle } from './input/reticle.ts';
import { routeExpressVerb } from './input/expressVerbs.ts';
import { blockingSurfaceUp, isInputLive } from './input/inputLive.ts';
import { byFinger, releasePointerLock } from './input/pointerLock.ts';
import { RigidBody, CapsuleCollider, useRapier, type RapierRigidBody } from '@react-three/rapier';
import type Rapier from '@dimforge/rapier3d-compat';
import type { CapsuleSize } from './game/beasts.ts';
import type { Anchor } from './game/spawnPlacement.ts';
import type { TransformCam } from './game/transformCam.ts';
import type { Strike } from './arms/strike.ts';
import type { GameState, PlayerBody } from './store/gameState.ts';
import type { Flat, Point } from './types/place.ts';
import { useGameStore } from './store/useGameStore.tsx';
import { isCaptureMode, getCaptureOpts } from './devtest/captureMode.ts';
import { titleViewBegin, titleViewEnd, titleViewOn } from './render/titleView.ts';
import { shotBegin, shotEnd } from './render/shotView.ts';
import { lookbookPose, applyLookbookPose, subscribeLookbook, lookbookHidesHands } from './render/lookbookState.ts';
import { getInput, frameIntents, clearHeldIntents, setIntent, setActive, resetInput } from './input/inputState.ts';
import { installBlurReset } from './input/blurReset.ts';
import { installPrimaryMouse } from './input/compatMouse.ts';
import { installPrimaryInput } from './input/primaryInput.ts';
import { registerTestHook } from './devtest/testBridge.ts';
import { notifyDenied } from './ui/denyToast.ts';
import { VERB_LEVELS } from './arms/verbGifts.ts';
import { PLAYER_SPAWN } from './game/playerSpawn.ts';
import { MOUNTS, rideEye, rideLoco, rideNow, rideSight, riding, rodeInto, stepRide } from './pets/ride.ts';
import { landStands } from './world/loadedChunks.ts';
import { makeTravel, movedTravel, resetTravel, foldTravel, viewRoll, viewFov } from './travel/travel.ts';
import { handsFull, travelPlayer } from './travel/playerTravel.ts';
import { TravelSlot } from './travel/TravelSlot.tsx';
import { FishingSlot } from './fishing/FishingSlot.tsx';

// PositionTracker extracted -> src/systems/PositionTracker.jsx (v6 de-monolith A3).




export const Player = ({ isWorldBuilt }: { isWorldBuilt: boolean }) => {
  const isWorldBuiltRef = useRef(isWorldBuilt);
  useEffect(() => {
    isWorldBuiltRef.current = isWorldBuilt;
  }, [isWorldBuilt]);

  const selectedBlock = useGameStore(state => state.selectedBlock);
  const camera = useThree().camera as THREE.PerspectiveCamera;
  const [attackType, setAttackType] = useState<'melee' | 'spell' | null>(null);
  const attackStartTime = useRef(0);
  // One reset timer for the pose: a new swing's replaces the last (the pose holds to the latest sweep's end), and an
  // unmount clears it, so none sets state on a player that is gone.
  const attackTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const endAttackAfter = (ms: number) => {
    clearTimeout(attackTimer.current);
    attackTimer.current = setTimeout(() => setAttackType(null), ms);
  };
  useEffect(() => () => clearTimeout(attackTimer.current), []);
  const rigidBodyRef = useRef<PlayerBody>(null);
  const playerVisualAnchorRef = useRef<THREE.Group>(null); // .parent === the RigidBody's Object3D (see settlePlayerToGround)
  const { rapier, world } = useRapier();

  const velocityY = useRef(0);
  const loftRef = useRef<number | null>(null); // a speed up or down that a power asked for, taken by the next frame's fall
  const wetRef = useRef({ at: -9, stroke: 0, face: NaN, on: false, dives: false }); // when the body last swam, and its last stroke: the sounds of getting in and of swimming; the face over it then, and whether it went under by choice
  const haulRef = useRef(0);            // until when wet feet haul up a steep bank, performance.now()/1000 (game/grounding.js)
  const haulsRef = useRef(false);       // whether the controller is set to climb one
  const underRef = useRef(false);       // whether the player's eye was last left under open water (store.submerged)
  const planarVelRef = useRef<Flat>({ x: 0, z: 0 }); // W4 game-feel: smoothed horizontal velocity (accel/decel ramp)
  const lastGroundedAtRef = useRef(0);     // W4 coyote-time: performance.now()/1000 of the last grounded frame
  const lastJumpPressRef = useRef<number | null>(null);   // W4 jump-buffer: performance.now()/1000 of the last jump-intent rising edge
  const prevJumpIntentRef = useRef(false); // edge-detect the jump intent so a held key only stamps the buffer once
  const lastStepRef = useRef(0);        // locomotion-audio: stride throttle (footstep cadence)
  const prevGroundedRef = useRef(true); // locomotion-audio: landing-edge detection
  const kickRef = useRef(makeKick());   // game-feel: per-verb camera-kick impulse (decays in the follow-cam)
  const seenHitRef = useRef(0);         // E-ter: last consumed `lastHitDir.t`, so one hit = one hurt-kick
  const controllerRef = useRef<Rapier.KinematicCharacterController | null>(null);
  const [travel] = useState(makeTravel); // the kite (src/travel/travel.js): what replaces the walk while it is on
  const knockbackVelocity = useRef(new THREE.Vector3(0, 0, 0));
  // S2-B1-M1: beast-form collider hot-swap. pendingFormSwapRef = a one-shot target capsule enqueued
  // on activeBeastForm transitions, consumed inside useFrame (atomic with the Rapier sweep), where game/formFit.js
  // places the new capsule where it fits. A ref -> zero re-renders (Game-Loop Isolation).
  const pendingFormSwapRef = useRef<CapsuleSize | null>(null);
  const roarPaidRef = useRef(0); // the ember the roar spent on the queued form, given back if its swap is refused
  // S2-B1-M3: the transform state machine (charge + duration + cooldown) + roar edge-detection.
  const beastSMRef = useRef(makeTransformState());
  const prevRoarRef = useRef(false);
  const roarAskedRef = useRef(false); // a press asked for the roar, which is held until the change is made or refused
  const voidhandSMRef = useRef(makeVoidhandState()); // S2-B2-M1: the VOIDHAND grab SM state
  const soulbindSMRef = useRef(makeSoulbindState()); // S2-B3-M4: the SOULBIND snare SM state
  const _lastCdMirror = useRef(0); // W3 M-HUD.2: throttle clock for the ability-bar cooldown mirror
  const imbueSMRef = useRef(makeImbueState()); // S2-B4-M5: the ELEMANCER imbue latch
  const prevImbueRef = useRef(false);
  const spawnProbeWaitRef = useRef(0); // KEVIN-FIX C1: the bounded spawn-probe wait, in seconds (game/spawnPlacement.js)
  const resumeWaitRef = useRef(0); // seconds the resumed save has been held (game/spawnPlacement.js resolveResumeSpawn)
  const blindFollowRef = useRef<{ left: number; anchor: Anchor | null }>({ left: 0, anchor: null }); // the spawn's blind drop, followed (game/spawnPlacement.js followBlindDrop)
  const stuckWatchRef = useRef(makeStuckWatch()); // the stuck-in-rock recovery's readings (game/stuckInRock.js)
  const fuseSMRef = useRef(makeFuseState()); // S2-B3-M6: the FUSE channel state
  const prevSnareRef = useRef(false);
  const voidhandVerbRef = useRef({ attack: false, cast: false }); // M3: held-click edges -> SM
  const prevGrabRef = useRef(false);
  // S2-B1-M7a: the third-person transform-cam window. { active, t (sec elapsed), fwd (facing captured
  // at roar-start so the behind-shot is stable) }. Started on the SM 'startCharge', applied in useFrame.
  const transformCamRef = useRef<TransformCam>({ active: false, t: 0, fwd: [0, 0, -1], phase: 'reveal', back: 0 });
  // The held view's scratch (B1): the eye, the aim, the view direction, the boom's target and its wall ray, reused
  // every frame so the hot path allocates nothing.
  const heldScratch = useRef<{ eye: Point; aim: THREE.Vector3; dir: THREE.Vector3; to: Point; back: Point; from: Point; flat: Point; fwd: Point }>(null);
  const revealScratch = useRef<{ eye: Point; to: Point; dir: Point; from: Point }>(null);

  // Initialize Rapier Kinematic Character Controller
  useEffect(() => {
    if (!world) return undefined;
    {
      const c = world.createCharacterController(CONTROLLER_OFFSET);
      c.enableAutostep(1.05, 0.2, true); // Step-up height of 1.05m
      c.enableSnapToGround(0.5); // snap to ground when descending slopes
      c.setMaxSlopeClimbAngle(MAX_SLOPE_CLIMB_RAD); // 45 degrees: what game/grounding.js calls walkable
      controllerRef.current = c;
      return () => {
        world.removeCharacterController(c);
        controllerRef.current = null;
      };
    }
  }, [world]);

  const spawnPosSet = useRef(false);
  const spawnAnchorRef = useRef<Anchor | null>(null); // the light a respawn rises at, or null for the origin (game/spawnPlacement.js respawnAnchor)
  const spawnRefs = { placed: spawnPosSet, probeWait: spawnProbeWaitRef, anchor: spawnAnchorRef }; // game/spawnPlacement.js returnToSpawn

  const lastCastTime = useRef(0);
  const CAST_COOLDOWN = 333;
  const cameraInitialized = useRef(false);

  const dodgeStateRef = useRef({
    isActive: false,
    duration: 0.4,       // total dodge duration (seconds)
    iframeDuration: 0.2, // invincibility window (~12 frames at 60fps)
    timeElapsed: 0,
    direction: new THREE.Vector3(),
    cooldown: 0.8,       // dodge cooldown (seconds)
    lastDodgeTime: 0
  });

  const lastAttackTime = useRef(0);
  const lastAttackTypeRef = useRef<typeof attackType>(null);
  const heavyReadyRef = useRef(false); // the heavy's READY tick plays once per charge
  const MELEE_COOLDOWN = SWING_COOLDOWN_MS; // milliseconds: the light string's cooldown (game/meleeString.js)

  // Expose camera globally for magic system
  useEffect(() => {
    useGameStore.setState({ gameCamera: camera });
  }, [camera]);

  // Expose player rigid body globally for raycast filtering
  useEffect(() => {
    if (rigidBodyRef.current) {
      rigidBodyRef.current.applyImpulse = (impulse: Point) => {
        knockbackVelocity.current.x += impulse.x;
        velocityY.current += impulse.y;
        knockbackVelocity.current.z += impulse.z;
      };
    }
    useGameStore.setState({ playerRigidBodyRef: rigidBodyRef, playerVisualAnchorRef });
    return () => {
      clearPlayerPoint();
      resetTravel(travel);
      useGameStore.setState({ playerRigidBodyRef: null, playerVisualAnchorRef: null, submerged: false });
    };
  }, []);

  // S2-B1-M1: enqueue a one-shot collider swap when the (single-writer) activeBeastForm transitions, once per change
  // (formSeenRef holds the form last acted on; the mount's form is taken as seen, the collider being made at the base
  // shape). Null -> restore BASE_CAPSULE, a form -> that form's capsule. The swap is consumed inside useFrame so it is
  // atomic with the Rapier sweep and never runs under capture.
  //
  // It must run after the frame that changed the form and before the next one, and two routes call it, whichever comes
  // first: React's effect, when React commits, and a timeout the store's change sets. The timeout is there because R3F
  // 9.8 commits after the next frame, and a form the transform state machine ends on that frame (any form entered from
  // the store rather than the roar) ended before its swap was queued. A form set and cleared before either runs is never
  // seen, as one React render would not have seen it.
  const formSeenRef = useRef(useGameStore.getState().activeBeastForm);
  const syncFormSwap = () => {
    const form = useGameStore.getState().activeBeastForm;
    if (form === formSeenRef.current) return;
    formSeenRef.current = form;
    if (form) {
      // ENTER: queue the swap -> consumed in useFrame so it is ATOMIC with the Rapier sweep.
      pendingFormSwapRef.current = BEAST_FORMS[form] || BASE_CAPSULE;
    } else {
      // EXIT/restore: back to base IMPERATIVELY here -- NOT via the useFrame queue, which sits
      // behind the dead-window early-return (a queued restore would not drain until manual respawn,
      // leaving the live collider a beast shape for the whole death screen). This is the
      // no-permanent-beast restore AT the death/load edge. Not always a shrink (the comet and the hawk
      // are narrower than the base), so the base capsule is placed where it fits (game/formFit.js).
      pendingFormSwapRef.current = null;
      roarPaidRef.current = 0; // a form that ended before its swap ran: its price stays spent, as any ended form's does
      if (rigidBodyRef.current) restoreBaseFitted(world, rapier, rigidBodyRef.current, controllerRef.current, { unindexed: GameMethods.placedCells?.unindexed() });
    }
  };
  const syncFormSwapRef = useRef(syncFormSwap);
  syncFormSwapRef.current = syncFormSwap;
  const activeBeastForm = useGameStore((s) => s.activeBeastForm);
  useEffect(() => { syncFormSwapRef.current(); }, [activeBeastForm]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = useGameStore.subscribe((state, prev) => {
      if (timer !== null || state.activeBeastForm === prev.activeBeastForm) return;
      timer = setTimeout(() => { timer = null; syncFormSwapRef.current(); }, 0);
    });
    return () => {
      unsubscribe();
      if (timer !== null) clearTimeout(timer);
    };
  }, []);

  // Safe-respawn coordinator: when player isAlive transitions from false to true, teleport player back to safe spawn coordinates
  const isAlive = useGameStore(state => state.isAlive);
  const lastAliveRef = useRef(true);
  useEffect(() => {
    // KEVIN-FIX C6: held intents (a W still down at death, a mid-channel verb) must not
    // persist through the death screen into the respawned run.
    if (!isAlive && lastAliveRef.current) resetInput();
    if (isAlive && !lastAliveRef.current) {
      // KEVIN-FIX C1 (the respawn deadlock): chunk streaming keys on the CAMERA, so it goes to the spawn with the body.
      // The body has lain where it fell through the death screen (the frozen branch of the frame loop), so that is the
      // fall the lit light nearest it is read from.
      const body = rigidBodyRef.current;
      const fell = body?.translation();
      // A fall inside a mission rises at its door, whatever light is near (missions/missions.js riseAt).
      const anchor = fell ? GameMethods.mission?.riseAt(fell) ?? respawnAnchor(fell.x, fell.z, litLights(useGameStore.getState())) : null;
      returnToSpawn(world, body, camera, EYE_HEIGHT_M, spawnRefs, anchor);
      // The siege about that light routs (night/siegeRun.js rout), so the rise is not among the mobs that made the fall.
      if (anchor) emit(EVENTS.risen, anchor.kind, anchor.x, anchor.z);
    }
    lastAliveRef.current = isAlive;
  }, [isAlive]);

  // Blows on their way down: each lands when its weapon does, aimed where the player looks then.
  const blowsRef = useRef<{ s: Strike & { nova?: boolean }; at: number }[]>([]);
  const asBeastRef = useRef(false);
  /** How far something thrown along `dir` flies, up to `reach`, before it meets a wall. */
  const wallAt = useCallback((dir: Point, reach: number) => {
    const body = rigidBodyRef.current;
    if (!body) return reach;
    const o = body.translation();
    const hit = world.castRay(new rapier.Ray({ x: o.x, y: o.y + 0.4, z: o.z }, dir), reach, true, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, body);
    return hit ? Math.max(1, hit.timeOfImpact - 0.4) : reach;
  }, [world, rapier]);
  const landBlow = useCallback((s: Strike & { nova?: boolean }) => {
    const body = rigidBodyRef.current;
    if (!body) return;
    if (s.nova) { landNova(s, { body }); return; }
    landStrike(s, { camera, body, wallAt });
  }, [camera, wallAt]);

  // The new fight (fight/playerFight.ts) times its own string and lands its own blows.
  const fightPress = useCallback((heavy: boolean) => {
    playerFight.press(heavy ? 'heavy' : 'light');
    if (heavy) emit(EVENTS.verbUsed, 'heavy');
    lastAttackTime.current = performance.now();
  }, []);

  const triggerMeleeAttack = useCallback((opts?: { heavy?: boolean; bufferedStep?: number }) => {
    const now = performance.now();
    if (GameMethods.powers?.strikes(!!opts?.heavy)) { noteSwing(opts?.heavy ? 0 : 1, !!opts?.heavy); lastAttackTime.current = now; return; } // a dragon's jaws
    const store = useGameStore.getState();
    // M5: in a beast form the melee re-skins — per-form cooldown, scaled damage, element spark. Read
    // the form once (transient getState); human (null element) = the identity (cooldown/damage x1).
    const beastEl = store.beastFormActive ? store.activeBeastForm : null;
    if (opts?.heavy && beastEl) {
      const { damage: raw } = solveMeleeDamage(store.getEffectiveAttributes(), getWeaponBaseDamage(store.equipment?.weapon, store.weaponTemper));
      const dealt = resolveFormMelee(raw, beastEl, store.getVerbMods?.().beastMeleeMult).dealt;
      if (GameMethods.beastPower?.(beastEl, dealt, camera)) { lastAttackTime.current = now; setAttackType('melee'); endAttackAfter(400); }
      return;
    }
    // HEAVY (game/heavyAttack.js): a charged release, the human sword's.
    const heavy = !!opts?.heavy;
    if (playerFight.ready && !beastEl) { fightPress(heavy); return; }
    // While a heavy is CHARGING the arm is drawn back: no light swing (T tapped during a mouse hold, or LMB during a
    // T hold). It used to swing — and start the 300 ms cooldown that then silently ate the charged release (the T
    // tapped late in the hold, as it lands under load: release 0).
    // The cooldown runs on this handler clock; a charged release is exempt from it: a press handled late and lifted
    // soon after is a full charge on the finger, and the cooldown its own light swing started used to drop that heavy
    // silently. So only a beast form's swing is asked meleeRefusal.
    // THE LIGHT STRING (game/meleeString.js): a human light swing asks the string, which owns its cooldown, its buffer and
    // its step. It does NOT also check lastAttackTime: a 300 ms check in front of pressSwing would refuse every press
    // inside the cooldown before it could buffer. A buffered press (bufferedStep) has already been through the string,
    // and IS the tap of the hold the charge refusal would see, so it skips both. A beast form's swing keeps its own
    // cooldown; a thrown heavy or a form's swing ends the string and holds the next light swing 300 ms.
    // The gate is game/meleeString.js gateSwing: the string step of this swing (0 for a heavy or a beast form's swing),
    // or -1 for none.
    const moves = beastEl ? SWORD_MOVES : weaponMoves(store.equipment?.weapon);
    const step = gateSwing(now, {
      heavy,
      moves,
      form: !!beastEl,
      bufferedStep: opts?.bufferedStep || 0,
      heavyHeld: isHeavyHeld(),
      refused: beastEl ? meleeRefusal(false, now, lastAttackTime.current, MELEE_COOLDOWN * formMeleeCooldownMult(beastEl)) : null,
    });
    if (step < 0) return;
    if (heavy) emit(EVENTS.verbUsed, 'heavy');
    const shape = swingShape(step, moves); // step 0 -> the light cone
    { const _kf = new THREE.Vector3(); camera.getWorldDirection(_kf); addKick(kickRef.current, localToWorldKick(_kf.x, _kf.z, KICK_PROFILES.melee)); } // game-feel: melee recoil
    playerFight.act(heavy ? 'heavy' : `light${Math.min(3, Math.max(1, step))}`); // from the saddle or the water
    lastAttackTime.current = now;
    // Every committed swing whooshes, hit or miss; what it lands on sounds at the target (the mob's 'hit', below the boss's).
    store.playAttackSounds?.(!!heavy);
    noteSwing(step, heavy);

    setAttackType('melee');
    // The hand plays its sweep out on its own clock (game/meleeString.js handSwing); this clears the attack type after.
    endAttackAfter(step ? slashSweep(step, moves).durationS * 1000 : 200);

    const effectiveStats = store.getEffectiveAttributes ? store.getEffectiveAttributes() : { strength: 10, agility: 10 };
    
    // Solve weapon base damage based on equipped weapon
    const equippedWeapon = store.equipment?.weapon;
    const baseWeaponDmg = getWeaponBaseDamage(equippedWeapon, store.weaponTemper);
    
    const { damage, isCrit } = solveMeleeDamage(effectiveStats, baseWeaponDmg);
    // M5: resolveFormMelee applies the form damage mult on TOP of getEffectiveAttributes() (derive-
    // never-bake; x1 for human) AND derives the spark from the LOCKED form element (beastEl ==
    // activeBeastForm) — NOT the live activeSpell, so spell-switching mid-form can't desync the spark
    // from the body (Digit1-4 is ungated in-form). Unit-locked in beasts.test.js (the wiring contract). Apex Predator's
    // beastMeleeMult (game/verbMods.js) scales a form's swing only.
    const { dealt, sparkType } = resolveFormMelee(damage, beastEl, store.getVerbMods ? store.getVerbMods().beastMeleeMult : 1);
    const blow: Strike & { nova?: boolean } = { moves, shape, heavy: heavy ? moves.heavy : null, dealt, isCrit, sparkType, last: true };
    // A full charge of Everfrost freezes everything about the player; otherwise the blow lands as the weapon swings, at
    // once or when its weight comes down (arms/strike.js).
    if (heavy && moves.art === 'freeze' && store.frostCharge >= 1) blow.nova = true;
    for (const { s, at } of blow.nova ? [{ s: blow, at: 90 }] : beastEl ? [{ s: blow, at: BEAST_FORMS[beastEl].landMs }] : blowsOf(blow)) {
      if (at > 0) blowsRef.current.push({ s, at: now + at });
      else landBlow(s);
    }
  }, [camera, landBlow, fightPress]);

  // What the powers ask of the body and the hand (powers/PowersRig.tsx).
  useEffect(() => {
    const loft = (speed: number) => { loftRef.current = speed; };
    const castPose: NonNullable<typeof GameMethods.castPose> = (el) => {
      if (el) playerFight.act(el);
      const _kf = new THREE.Vector3(); camera.getWorldDirection(_kf); addKick(kickRef.current, localToWorldKick(_kf.x, _kf.z, KICK_PROFILES.cast));
      setAttackType('spell');
      endAttackAfter(150);
    };
    const carry = (p: Point) => {
      if (!rigidBodyRef.current) return;
      placeBody(world, rigidBodyRef.current, p);
      rigidBodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
      velocityY.current = 0;
    };
    // One press turns: the roar is held for as long as the change takes (game/beastTransform.ts), however few frames that is. One more turns
    // back, but not the second tap of the press that turned.
    const roar = () => {
      const { beastFormActive, beastCharging } = useGameStore.getState();
      if (beastCharging || (beastFormActive && playNow() / 1000 - beastSMRef.current.activeSince < 1)) return false;
      roarAskedRef.current = true;
      return true;
    };
    Object.assign(GameMethods, { loft, castPose, carry, roar });
    return () => { if (GameMethods.loft === loft) for (const k of ['loft', 'castPose', 'carry', 'roar'] as const) delete GameMethods[k]; };
  }, [camera, world]);

  const triggerSpellCast = useCallback(() => {
    const now = performance.now();
    if (now - lastCastTime.current < CAST_COOLDOWN) return;
    lastCastTime.current = now;
    { const _kf = new THREE.Vector3(); camera.getWorldDirection(_kf); addKick(kickRef.current, localToWorldKick(_kf.x, _kf.z, KICK_PROFILES.cast)); } // game-feel: cast push

    const store = useGameStore.getState();

    // ELEMANCER: the imbue latch resolves here, before the spawn, because the element a projectile carries is read at
    // its spawn; a latch resolved in the frame loop would tag the next cast instead of this one. The mouse and the F key
    // both cast through this function, so neither can leave the stance armed. The reducer decides; this call is its
    // `castFired` input.
    const imbue = decideImbue(imbueSMRef.current, {
      imbueEdge: false,          // arming is the frame loop's job; this call is only ever a cast
      castFired: true,
      active: getInput().active,
      alive: store.isAlive,
      canIgnite: (store.unlockedTalents?.['elemancer_imbue'] ?? 0) > 0,
      owned: (store.unlockedTalents?.['elemancer_imbue'] ?? 0) > 0,
      canPay: canAfford(store.ember, IMBUE_COST),
    });
    if (imbue.action === 'consume') armImbueCast(KIND_BY_SPELL[store.activeSpell] || 'burning');

    let cast = false;
    if (store.castSpell) {
      const currentSpell = store.activeSpell || 'fireball';
      cast = store.castSpell(currentSpell) === true;
      if (cast) { deeds.casts += 1; playerFight.act(HERO_SPELL[currentSpell] ?? 'void'); }
    }

    // The latch's decision is applied only to a cast that went out. castSpell refuses one it has no mana for, and says
    // so: that press takes no ember, the stance stays armed, and the kind parked for it is withdrawn so no later cast
    // carries it.
    if ((imbue.action === 'consume' || imbue.action === 'unpaid') && !cast) {
      consumeImbueCast();
    } else {
      imbueSMRef.current = imbue.sm;
      // consume, unpaid and disarm all end the stance; disarm is a cast while dead or with input released, and charges nothing
      if (imbue.action !== 'none') store.setImbueArmed(false);
      if (imbue.action === 'consume') {
        store.spendEmber(IMBUE_COST); // canPay above read the bar with nothing spent since
      } else if (imbue.action === 'unpaid') notifyDenied('no-ember'); // spent by another verb since the arm: the cast went out plain
    }

    setAttackType('spell');
    endAttackAfter(150);
  }, [camera]); // reads store.activeSpell via getState (not the closure) -> depend on camera (used), not activeSpell -> stable callback, input-listener effect no longer re-subscribes on every spell switch

  useEffect(() => {
    // WRITER: the keyboard/mouse listeners are the INPUT SOURCE. They mirror movement keys into
    // the input-intent module so the verb loop reads intents, not raw keys. Bindings are UNCHANGED.
    const handleKeyDown = (e: KeyboardEvent) => {
      // WASD -> continuous movement intents (W=forward, S=back, A=left, D=right).
      if (e.code === 'KeyW') setIntent('moveF', true);
      else if (e.code === 'KeyS') setIntent('moveB', true);
      else if (e.code === 'KeyA') setIntent('moveL', true);
      else if (e.code === 'KeyD') setIntent('moveR', true);

      // The hook: a press throws it, and holding the key past the bite lets go at the release (src/travel/hook.js).
      if (e.code === 'KeyQ' && !e.repeat) setIntent('hook', true);

      if (e.code === 'Space') {
        if (!e.repeat) setIntent('kite', true);
        setIntent('jump', true);
      }

      // The ONE consumer (useFrame, ~line 891) only clears this intent when input is LOCKED, and there was
      // no keyup branch to clear it either — so a Shift pressed with a panel open, or on the title screen
      // (GameScene mounts this listener before the game starts), latched the intent and spent it as an
      // unrequested 0.4s roll with i-frames the instant pointer lock came back. blurReset only fires on
      // window blur, and the window keeps focus while a panel is open.
      // Windows repeats a held Shift, so only the press itself rolls: a player who holds it to run rolled every 0.8 s.
      if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) {
        if (isInputLive(useGameStore.getState(), getInput().active)) setIntent('dodge', true);
      }

      // The new fight's other view.
      if (e.code === 'KeyV' && playerFight.able && !e.repeat && isInputLive(useGameStore.getState(), getInput().active)) otherView();
      // R wakes the Heart, and X binds a monster (powers/, game/soulbind.js).
      if (!e.repeat && isInputLive(useGameStore.getState(), getInput().active)) {
        if (e.code === 'KeyR') GameMethods.powers?.awaken();
        else if (e.code === 'KeyX' && !((useGameStore.getState().unlockedTalents?.soulbind_snare ?? 0) > 0)) notifyDenied('bind-shut', `${VERB_LEVELS[0][0]}`);
      }
      if (e.code === 'KeyX') setIntent('snare', true);

      // Held C: a right click places where it would open a chest or cast at a mob (input/verbRouter.js). C, not Alt: on
      // Windows an Alt press and release dropped the pointer lock in Chromium before main@{#1577353} (bug 40734020), and
      // Firefox raises its menu bar on Alt. On macOS a key let go while Cmd is down sends no keyup (Mozilla bug 1299553),
      // so any keydown with Cmd or Ctrl down, the modifier's own included, lets go of C: a C pressed with one is copy.
      if (e.metaKey || e.ctrlKey) setIntent('forcePlace', false);
      else if (e.code === 'KeyC') setIntent('forcePlace', true);

      // 2026-06-28 (Kevin): magic spells are the marquee feature -> the prime F key CASTS the
      // selected spell; melee moves to T. Both gate on input being live, inside the router, like every other live verb.
      if (e.code === 'KeyE' && !titleViewOn() && isInputLive(useGameStore.getState(), getInput().active)) playerFight.guard(true);
      const express = titleViewOn() ? null : routeExpressVerb(e.code, useGameStore.getState(), getInput().active);
      if (express && !e.repeat && GameMethods.ship?.verb()) return;
      if (express === 'cast') { if (!e.repeat) GameMethods.powers?.press(); }
      else if (express === 'slam' && !e.repeat) voidhandVerbRef.current.cast = true;
      else if (express === 'hurl' && !e.repeat) voidhandVerbRef.current.attack = true;
      else if (express === 'melee' && !e.repeat) { // a held T CHARGES a heavy now; its key-repeat used to spam taps
        triggerMeleeAttack();
        // The heavy is the human sword's: not in a beast form (R9.2), not with the voidhand full (R9.3, as LMB).
        // input/primaryInput.js pressKey, the charge counted from the keydown's own time (review round 3).
        primary.pressKey(e.timeStamp);
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyF') GameMethods.powers?.release();
      else if (/^Digit[1-4]$/.test(e.code)) GameMethods.powers?.release(Number(e.code[5]) - 1);
      // macOS sends no keyup for a key let go while Cmd is down (Mozilla bug 1299553): the player ran on by themselves until
      // W was pressed again. What is still held when Cmd comes up is let go here; a key really held repeats itself back.
      if (e.code === 'MetaLeft' || e.code === 'MetaRight') { clearHeldIntents(); cancelHeavy(); playerFight.guard(false); GameMethods.powers?.releaseAll(); }
      if (e.code === 'KeyT') releaseHeavySwing('key', e.timeStamp);
      if (e.code === 'KeyE') playerFight.guard(false);
      if (e.code === 'KeyW') setIntent('moveF', false);
      else if (e.code === 'KeyS') setIntent('moveB', false);
      else if (e.code === 'KeyA') setIntent('moveL', false);
      else if (e.code === 'KeyD') setIntent('moveR', false);

      if (e.code === 'Space') {
        setIntent('kite', false);
        setIntent('jump', false);
      }

      if (e.code === 'KeyX') setIntent('snare', false);

      if (e.code === 'KeyC') setIntent('forcePlace', false);
      if (e.code === 'KeyQ') setIntent('hook', false);

      // Shift was the ONE held key with no release branch. Releasing it must clear the intent even if the
      // press was refused above, so a Shift held across a panel open/close cannot arrive as a queued roll.
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        setIntent('dodge', false);
      }
    };
    // #72 VERB ROUTER: ONE listener, one click -> exactly ONE verb (design-of-record:
    // docs/superpowers/specs/2026-06-10-crafty-72-verb-router-design.md). ctx is built from
    // the LIVE seams: the same melee cone damage uses (router-attack ≡ swing-lands), a narrow
    // aim cone over the collider-less mobs (the through-mob guard), and Terrain's single 8m
    // build ray via the GameMethods registry (this file stays worker-token-free — gated).
    // #72 VERB ROUTER (unchanged logic): extracted to performVerb(button) so the touch overlay
    // (M1) reuses the identical ctx-build + routeMouseVerb dispatch (spec section 2 seam table).
    let castHeld = false; // the second button's own press began a spell, so its release ends one
    const performVerb: NonNullable<GameState['performVerb']> = (button, by) => {
      if (button !== 0 && button !== 2) return;
      const store = useGameStore.getState();
      // KEVIN-FIX C2: fire shares movement's gates — dead players don't shoot (the old
      // asymmetry presented as "can fire but cannot move" whenever the booleans disagreed). The one predicate
      // (input/inputLive.js) adds the surfaces: no click behind a panel, the ending or the context-loss panel is a verb.
      if (!isInputLive(store, getInput().active)) return;
      // The camera is still the title's, coming down from above and behind: a second click on Start is not a verb.
      if (titleViewOn()) return;
      if (!rigidBodyRef.current) return;
      if (GameMethods.ship?.verb()) return 'ship'; // her wheel in hand: a click is her gun's (src/ship/ship.ts)

      // The ctx and the build ray's hit, built by the same function the crosshair's state is (input/aimContext.js).
      const { ctx, hit } = aimContext({
        camera, body: rigidBodyRef.current, store, methods: GameMethods, now: performance.now(), forcePlace: getInput().forcePlace,
      });
      let verb = by === 'use' ? routeUse(ctx) : routeMouseVerb(button, ctx);
      // With someone at arm's length a click is a blow, wherever the ground is.
      if (verb === 'mine' && playerFight.ready && (playerFight.faces(3.4) || playerFight.throws()) && !store.voidhandHeld) verb = 'attack';
      // Neither a giant nor a dragon digs.
      if (button === 0 && GameMethods.powers?.body()) verb = 'attack';
      // The second button guards while a foe is near, and is "use" the rest of the time. A tap has nobody to let it go.
      if (button === 2 && by && verb === 'cast' && playerFight.ready && playerFight.faces(4.5) && !store.voidhandHeld && !store.beastFormActive) { playerFight.guard(true); return 'guard'; }

      if (verb === 'attack') {
        if (store.voidhandHeld) voidhandVerbRef.current.attack = true; // M3: HELD re-skin -> SM 'hurl'
        else triggerMeleeAttack();
      } else if (verb === 'cast') {
        if (store.voidhandHeld) voidhandVerbRef.current.cast = true;   // M3: HELD re-skin -> SM 'slam'
        else if (GameMethods.powers) { castHeld = button === 2; GameMethods.powers.press(); }
        else triggerSpellCast(); // S2-B4-M5: the latch resolves INSIDE this call, before the spawn
      } else if (verb === 'mine') GameMethods.terrainVerbs?.mine(hit);
      else if (verb === 'place') GameMethods.terrainVerbs?.place(hit);
      else if (verb === 'interact') GameMethods.terrainVerbs?.open(hit);
      if (verb === 'mine' || verb === 'place') { fightLook.workUntil = performance.now() + 3000; playerFight.act(verb === 'mine' ? 'dig' : 'place', verb === 'mine' ? 420 : 0); }
      return verb;
    };
    // HEAVY MELEE (game/heavyAttack.js): the tap has already swung inside performVerb; HOLDING the primary on an attack
    // starts the charge, and the release throws the heavy. ONE press path for every input that HAS a release: the real
    // mouse here, and (Phase 0c) the touch overlay's action button through the store seams published below. Touch used
    // to call performVerb with no release event at all — which is why it could never charge, and why a press it never
    // released would have slowed the walk forever; its button now releases on up, cancel, lost capture and leave.
    // `source` names the input holding the charge, so another input's release cannot end it (R9.3).
    // A beast form's hold lets its own power go (arms/beastPower.ts).
    // input/primaryInput.js owns the press, the release and their publication to the store (review round 3: inline here,
    // a store wrapper that dropped the lift's time stayed green across the suite; tests/gates/primary-input-gates.test.jsx
    // drives the published seams). Each takes `at`, the event's own time, so the hold is read on the input and not on a
    // handler a stall delayed (heavyAttack inputTime): the touch overlay, the mouse pair (compatMouse) and T (pressKey,
    // and its keyup through releasePrimary) all pass it. The touch
    // overlay dispatches through the store: performVerb (M1: cast), pressPrimary / releasePrimary (Phase 0c: the held
    // action button — the same press and release the mouse uses, as the 'touch' source).
    const primary = installPrimaryInput({
      performVerb,
      setState: useGameStore.setState,
      getState: useGameStore.getState,
      isInputLive: () => isInputLive(useGameStore.getState(), getInput().active),
      throwHeavy: () => triggerMeleeAttack({ heavy: true }),
      letGo: () => playerFight.letGo(),
      rod: () => GameMethods.fishing,
      now: () => performance.now(),
    });
    const { pressPrimary, releasePrimary: releaseHeavySwing } = primary;
    padPlay.heavy = (at) => { playerFight.mean(); primary.pressKey(at); };
    // Centralized active gate: the ONE pointer-lock read in the controller. Pointer-lock is the
    // KB+mouse "input is live" source today; setActive() routes it into the intent module so the
    // verb loop gates on getInput().active (a future touch layer sets active from its own focus).
    const handlePointerLockChange = (e?: Event) => {
      const locked = !!document.pointerLockElement;
      // Called without an event as the controller mounts. A lock already held then counts; no lock says nothing, since a
      // finger takes none, and it may have pressed Start while the scene was still downloading (ui/lazyScene.js).
      if (!locked && !e) return;
      // Asked for before a surface went up, granted after it: with the lock held, nothing on that surface can be clicked.
      if (locked && blockingSurfaceUp(useGameStore.getState())) { releasePointerLock(); return; }
      setActive(locked);
      // W1: the FIRST real pointer-lock = the player has entered play -> latch the gameStarted flag
      // (the single authoritative writer; the one-way latch makes repeated calls a no-op).
      if (locked) useGameStore.getState().markGameStarted();
    };
    // KEVIN-FIX C3: the missing FAILURE channel — a rejected requestPointerLock (Chrome's
    // ~1-2.5s post-ESC cooldown, no-user-activation) could strand active=true with no lock:
    // crosshair shown, clicks firing, mouse-look dead, no recovery surface.
    const handlePointerLockError = () => {
      setActive(false);
    };
    handlePointerLockChange();
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    // REVIEW F2 (input/compatMouse.js): a touch tap is followed by compatibility mousedown / mouseup events, which reached
    // the window mouse listeners and pressed the primary AGAIN as 'mouse' — the touch action button swung twice per tap,
    // and a tap on any other touch control swung, mined or placed. An echo is not input: installPrimaryMouse is the
    // echo-filtered mousedown / mouseup pair, and a mouseup takes its mousedown's verdict.
    const onSecondUp = (e: MouseEvent) => { if (e.button === 2 && castHeld) { castHeld = false; GameMethods.powers?.release(); } };
    window.addEventListener('mouseup', onSecondUp);
    const primaryMouse = installPrimaryMouse({ pressPrimary, releaseHeavySwing, now: () => performance.now() });
    // What a spec reads of the primary: the compatibility events dropped by type, the presses by source, and the verb
    // each source's last press was routed to.
    registerTestHook('readCompatMouse', () => ({ dropped: primaryMouse.dropped(), presses: primary.presses(), verbs: primary.verbs() }));
    document.addEventListener('pointerlockchange', handlePointerLockChange);
    document.addEventListener('pointerlockerror', handlePointerLockError);
    const letGo = (e: Event) => {
      if (e.type === 'blur' || (e as MouseEvent).button === 2) playerFight.guard(false);
      if (e.type === 'blur') GameMethods.powers?.releaseAll(); // the other window gets the key's release
    };
    window.addEventListener('mouseup', letGo);
    window.addEventListener('blur', letGo);
    // B8: clear held movement intents on focus loss (alt-tab drops the keyup -> keys stuck ON).
    const removeBlurReset = installBlurReset();
    return () => {
      window.removeEventListener('mouseup', letGo);
      window.removeEventListener('blur', letGo);
      primaryMouse.remove();
      window.removeEventListener('mouseup', onSecondUp);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      document.removeEventListener('pointerlockchange', handlePointerLockChange);
      document.removeEventListener('pointerlockerror', handlePointerLockError);
      removeBlurReset();
      padPlay.heavy = null;
      primary.remove(); // clears performVerb / pressPrimary / releasePrimary: symmetry with the playerRigidBodyRef teardown — don't retain a stale closure across remount
    }
  }, [camera, triggerMeleeAttack, triggerSpellCast]);

  /** A death or a fall out of the world: no run, fall, shove, roll or flight goes on where the player rises. */
  const dropMotion = () => {
    velocityY.current = 0;
    knockbackVelocity.current.set(0, 0, 0);
    planarVelRef.current = STOPPED;
    if (dodgeStateRef.current.isActive) {
      dodgeStateRef.current.isActive = false;
      useGameStore.setState({ isPlayerInvincible: null });
    }
    resetTravel(travel);
  };

  const handsRef = useRef<THREE.Group>(null);
  const followRef = useRef(new Follow());
  const quakeRef = useRef(0); // the old shake's size as last seen: what it rose by is a new one
  const afootRef = useRef(false); // on the player's own feet: the view behind the hero is for them
  const steppedRef = useRef(false); // this frame's step went all the way: nobody died, and no world is waited for
  const stepPlayer = (state: RootState, frameDelta: number) => {
    // R2.6: the player controller runs on REAL time — the camera and input never freeze — and applies the
    // hitstop to its own motion below (bodyDt), so the blow lands without the view seizing up.
    const delta = realDelta(frameDelta);
    // The intents of this frame (transient, alloc-free: Game-Loop Isolation), read here and nowhere else in it, before any
    // early return, so that every frame spends its taps.
    const input = frameIntents();
    // Cleared every frame, set only where the follow places the camera below (render/followView.js): every other branch
    // that places it, and every early return, leaves the view marked as not the follow.
    markFollowView(false);
    if (!rigidBodyRef.current) return;

    // Dev capture mode: pin the follow-cam to a fixed pose so frames are byte-stable.
    // Physics is paused in this mode, so we bypass all rigidbody-driven camera logic
    // (lerp/bob/shake/FOV) and hard-set a known camera. No-op in normal gameplay.
    if (isCaptureMode()) {
      const { position, lookAt } = getCaptureOpts().camera;
      clearPlayerPoint();
      camera.position.set(position[0], position[1], position[2]);
      camera.up.set(0, 1, 0);
      camera.lookAt(lookAt[0], lookAt[1], lookAt[2]);
      camera.fov = 75;
      camera.updateProjectionMatrix();
      return;
    }

    // The lookbook probe's camera pin (render/lookbookState.js): null unless the page was opened with ?lookbook=1 AND
    // a script posed it, so this is one null read per frame in play. Same early-return shape as capture above, but
    // the world is NOT paused: the physics step, mobs, weather and the clock keep running — motion-on frames are its
    // whole point. What stops is THIS controller, from this return to the end of the callback: movement and the KCC,
    // the death branch, the void-fall guard and the beast / voidhand / imbue state machines. And PositionTracker
    // publishes camera.position as store.playerPosition, so while posed allies, chunk streaming, the spawner and a
    // manual save see the hero-shot camera, not the body; the mobs' senses read the body (render/lookbookSeam.js).
    const lookPose = lookbookPose();
    if (lookPose) {
      clearPlayerPoint();
      applyLookbookPose(camera, lookPose);
      return;
    }
    // Where the player is for the systems that follow them (game/playerPoint.js): the body's eye, not the camera,
    // which a beast form holds behind the body.
    setPlayerPoint(rigidBodyRef.current.translation());

    // Wake up physics body
    rigidBodyRef.current.wakeUp();

    // Input is live (input/inputLive.js): the gate is open, the player is alive and no surface covers the game. Read once
    // for the frame; the Aspect machines and the walk below all take it, so a chest opened from the world on touch, which
    // drops no gate, stops them too. Transient reads, no subscription (Game-Loop Isolation).
    const inputLive = isInputLive(useGameStore.getState(), getInput().active);
    // The Aspect verbs' clock, seconds: the play clock (game/worldClock.js playNow), so a pause holds the form's length,
    // the grab's hold and every cooldown, while a hitstop, which holds the world and not the hands, lets a held roar or
    // grab finish its charge. The HUD's cooldown mirror reads it for the Aspects, so their cooldownUntil is one domain.
    const verbNow = playNow() / 1000;

    // S2-B1-M3: tick the beast-transform state machine (the ROAR verb) HERE — below the capture
    // early-return (so it NEVER ticks under the visual gate) but ABOVE the dead-window early-return
    // below, so an in-flight roar charge CANCELS at the death edge via the SM's own `!alive` guard
    // instead of tunnelling through the dead window and auto-firing on respawn (review B1). Reads the
    // abstract `roar` intent transiently (never a raw key) + drives the M1 enter/exitBeastForm store
    // authority; the store's beastFormActive is the single active-truth, the SM owns only the charge +
    // duration/cooldown timers. `active` is the frame's inputLive above, so no transform starts under a
    // panel or any other surface, whichever way it opened. (No setIntent('roar',false) on
    // exit: the roarEdge + cooldown already block instant re-trigger.) `canPay` is a
    // full ember bar. set() fires only on transitions.
    //
    // NOT ENOUGH EMBER is said here, once a frame at most, from the Aspect reducers below: each returns 'short' for a
    // press only the price refused and 'unpaid' for a started verb whose price another verb spent before it landed (the
    // imbue's 'unpaid', which needs the cast's outcome, is said in triggerSpellCast instead). The
    // reducers hold every other gate, so a press that would do nothing at any bar says nothing, and the keyboard and the
    // touch ring, which write the same intents, are told alike.
    let emberShort = false;
    {
      const roar = input.roar || roarAskedRef.current;
      const roarEdge = roar && !prevRoarRef.current;
      prevRoarRef.current = roar;
      const st = useGameStore.getState();
      const { sm, action } = decideTransform(beastSMRef.current, {
        isBeast: st.beastFormActive,
        roar,
        roarEdge,
        active: inputLive,
        alive: st.isAlive,
        now: verbNow,
        // The Primal Roar talent and a full ember bar (the roar is a signature ability, not free); both gate the charge's
        // start and its commit, and canPay is read this frame, so the spend below is covered.
        canEnter: !riding() && !GameMethods.ship?.aboard(),
        canPay: barPays(ROAR_COST),
        // A longer roar (Primal Endurance, Untamed, Ember Fang): the form's length from the verb numbers.
        formDurationSec: st.getVerbMods().roarSec,
      });
      beastSMRef.current = sm;
      if (!sm.charging) roarAskedRef.current = false;
      if (action === 'startCharge') {
        // M7a: begin the third-person transform-cam reveal — capture the facing NOW (horizontal) so the
        // behind-shot is a STABLE orbit, not mouse-jittered during the cinematic.
        const d = new THREE.Vector3();
        camera.getWorldDirection(d);
        d.y = 0;
        if (d.lengthSq() > 1e-6) d.normalize(); else d.set(0, 0, -1);
        transformCamRef.current = { active: true, t: 0, fwd: [d.x, 0, d.z], phase: 'reveal', back: 0 };
        st.setBeastCharging(true); // M7c: beat-1 anticipation begins
      } else if (action === 'enter') {
        // UNLEASH: the bar is spent only on a real transform (enterBeastForm returns false when it rejects: already in a
        // form, or dead), so a no-op enter drains nothing. A form with no room where the player stands (the golem in a
        // two-high tunnel) is refused before that, and said (game/formFit.js).
        const element = elementForSpell(st.activeSpell);
        if (!formHasRoom(world, rapier, rigidBodyRef.current, BEAST_FORMS[element], { unindexed: GameMethods.placedCells?.unindexed() })) {
          notifyDenied('no-room');
          cutTransformCam(transformCamRef.current);
        } else if (st.enterBeastForm(element)) {
          // Kept until the frame's swap places the form: a refusal there gives it back (game/formRefusal.js).
          roarPaidRef.current = st.spendEmber(ROAR_COST) ? ROAR_COST : 0;
          emit(EVENTS.verbUsed, 'roar');
          // AUDIO (the owed B1 backfill): the ROAR finally SOUNDS — spatial at the player.
          const rp = st.playerPosition;
          if (st.playSpatialSound && rp) st.playSpatialSound('roar', [rp.x, rp.y, rp.z], 1, 30);
          // music-motif v2: the WILDHEART stinger under the roar (the transform IS the signature)
          if (st.playSpatialSound && rp) {
            const nowS = performance.now() / 1000;
            if (nowS - _lastWildheartMotif > MOTIF_COOLDOWN_SEC) {
              _lastWildheartMotif = nowS;
              st.playSpatialSound('motifWildheart', [rp.x, rp.y, rp.z], 1, 40);
            }
          }
        }
        st.setBeastCharging(false); // M7c: anticipation -> BURST + the avatar entrance take over
      } else if (action === 'cancel' || action === 'unpaid') {
        // M7a: roar released early, or its price spent by another verb -> ease the transform-cam back to FPV (jump it
        // to the return phase).
        cutTransformCam(transformCamRef.current);
        st.setBeastCharging(false); // M7c: charge cancelled
        if (action === 'unpaid') emberShort = true;
      } else if (action === 'short') {
        emberShort = true;
      } else if (action === 'exitTimer' || action === 'exitManual') {
        st.exitBeastForm();
      }
    }

    // S2-B2-M1: the VOIDHAND grab SM — tap V to grab a phantom block (orbits as a shield), re-press V to
    // release. Transient intent reads; the store holds the single held-truth; set() only on transitions
    // (Game-Loop-Isolation). A grab is ALWAYS a phantom (never a voxel edit -> no re-mesh). canGrab is the
    // voidhand_grasp talent and canPay the ember bar; release is a hurl or slam (the attack/cast edges), a re-press, or
    // the max-hold timer.
    {
      const grab = input.grab;
      const grabEdge = grab && !prevGrabRef.current;
      prevGrabRef.current = grab;
      // M3: single-frame held-click edges from the #72 dispatcher (consumed + cleared here)
      const vAtk = voidhandVerbRef.current.attack; voidhandVerbRef.current.attack = false;
      const vCast = voidhandVerbRef.current.cast; voidhandVerbRef.current.cast = false;
      const stv = useGameStore.getState();
      const vmods = stv.getVerbMods(); // the grab's and the snare's numbers for this frame (talents and relic)
      const { sm: vsm, action: vaction, keep: vkeep } = decideVoidhand(voidhandSMRef.current, {
        held: stv.voidhandHeld,
        grabEdge,
        attack: vAtk,
        cast: vCast,
        active: inputLive,
        alive: stv.isAlive,
        now: verbNow,
        canGrab: (stv.unlockedTalents?.['voidhand_grasp'] ?? 0) > 0,
        // Read this frame, which is the frame a 'grab' commits, so the spend below is covered.
        canPay: barPays(GRAB_COST),
        throws: vmods.grabThrows, // a second grab (Twin Grasp, Lodestone): a hurl or slam keeps the next block
        holdSec: vmods.holdSec,
      });
      voidhandSMRef.current = vsm;
      if (vaction === 'grab') {
        stv.spendEmber(GRAB_COST); // canPay vetted it this frame
        emit(EVENTS.verbUsed, 'grab');
        // M3: tint from the looked-at block when it's a KNOWN voxel (worldBlocks); else placeholder.
        const gHit = GameMethods.castBuildRay ? GameMethods.castBuildRay() : null;
        const known = gHit ? stv.worldBlocks?.get(gHit.targetCoords) : undefined;
        stv.setVoidhandHeld(true);
        // A monster in view is what it takes; with none, a boulder.
        stv.setHeldPhantom(GameMethods.voidGrip?.seize(camera) ? null : { color: (known !== undefined && PHANTOM_BLOCK_COLORS[known]) || '#A9966E' });
        const gp = stv.playerPosition; // AUDIO: the grab chirp carries the whole-tone Aspect motif
        if (stv.playSpatialSound && gp) stv.playSpatialSound('grab', [gp.x, gp.y, gp.z], 1, 20);
      } else if (vaction === 'hurl') {
        // launch along camera-forward from just ahead of the head (the phantom visually snaps to it)
        const hd = new THREE.Vector3();
        camera.getWorldDirection(hd);
        const ho = steadyEye(rigidBodyRef.current.translation(), new THREE.Vector3()).add(hd.clone().multiplyScalar(1.2));
        if (GameMethods.voidGrip?.release(camera)) { if (vkeep) stv.setHeldPhantom({ color: '#A9966E' }); }
        else {
          requestHurl({ x: ho.x, y: ho.y, z: ho.z }, { x: hd.x, y: hd.y, z: hd.z }, stv.heldPhantom?.color ?? undefined);
          if (stv.playSpatialSound) stv.playSpatialSound('hurl', [ho.x, ho.y, ho.z], 1, 25); // AUDIO: launch whoosh
        }
        if (!vkeep) { // a grab that held another block keeps it in hand
          stv.setVoidhandHeld(false);
          stv.setHeldPhantom(null);
        }
      } else if (vaction === 'slam') {
        if (GameMethods.voidGrip?.release(camera, true)) { if (vkeep) stv.setHeldPhantom({ color: '#A9966E' }); }
        else requestSlam({ x: phantomWorldPos.x, y: phantomWorldPos.y, z: phantomWorldPos.z }, stv.heldPhantom?.color ?? undefined);
        if (stv.playSpatialSound) stv.playSpatialSound('slam', [phantomWorldPos.x, phantomWorldPos.y, phantomWorldPos.z], 1, 30); // AUDIO: the heavy thump
        { const _kf = new THREE.Vector3(); camera.getWorldDirection(_kf); addKick(kickRef.current, localToWorldKick(_kf.x, _kf.z, KICK_PROFILES.slam)); } // game-feel: slam recoil (hard down + forward)
        // music-motif v2: the VOIDHAND stinger on the slam (gravity's signature), 10s-guarded
        if (stv.playSpatialSound) {
          const nowS = performance.now() / 1000;
          if (nowS - _lastVoidhandMotif > MOTIF_COOLDOWN_SEC) {
            _lastVoidhandMotif = nowS;
            stv.playSpatialSound('motifVoidhand', [phantomWorldPos.x, phantomWorldPos.y, phantomWorldPos.z], 1, 40);
          }
        }
        if (!vkeep) {
          stv.setVoidhandHeld(false);
          stv.setHeldPhantom(null);
        }
      } else if (vaction === 'drop' || vaction === 'cancel' || vaction === 'unpaid') {
        GameMethods.voidGrip?.drop();
        stv.setVoidhandHeld(false);
        stv.setHeldPhantom(null);
      }
      if (vaction === 'short' || vaction === 'unpaid') emberShort = true;

      // S2-B3-M4: the SOULBIND snare SM — the voidhand block's sibling. Target validity is computed
      // PER FRAME (the mob keeps moving; holding aim IS the skill — design §2).
      const SNARE_RANGE = 12;
      const SOULBIND_JADE = '#3DFFB0';
      const snareIn = input.snare;
      const snareEdge = snareIn && !prevSnareRef.current;
      prevSnareRef.current = snareIn;
      let snareTargetId = null;
      let snareTarget = null;
      if (GameMethods.checkMobsInMeleeCone) {
        const sDir = new THREE.Vector3();
        camera.getWorldDirection(sDir); // unflattened — aim where you LOOK (the aimedMobDist precedent)
        const sFrom = steadyEye(rigidBodyRef.current.translation(), new THREE.Vector3());
        // A wider snare (Wide Snare, Snare Knot) widens the aim cone; Communion raises the share of health a target binds at.
        const candidates = GameMethods.checkMobsInMeleeCone(sFrom, sDir, SNARE_RANGE, vmods.snareArc) || [];
        // nearest snareable: weakened (at or under snareHpFrac of its health), hostile and bindable (no elite, no villager)
        // The one the tether is on keeps it, however near another steps: a channel ends on its own creature or not at all.
        const bound = soulbindSMRef.current.channeling ? soulbindSMRef.current.targetId : null;
        let best = null, bestD = Infinity;
        for (const e of candidates) {
          if (!e || e.passive || !canBind(e) || e.health <= 0 || e.health > vmods.snareHpFrac * e.maxHealth) continue;
          const dx = e.position.x - sFrom.x, dz = e.position.z - sFrom.z;
          const d = e.id === bound ? -1 : dx * dx + dz * dz;
          if (d < bestD) { bestD = d; best = e; }
        }
        if (best) { snareTargetId = best.id; snareTarget = best; }
      }
      const squadCap = vmods.squadCap;
      const { sm: ssm, action: saction } = decideSoulbind(soulbindSMRef.current, {
        snareEdge,
        active: inputLive,
        alive: stv.isAlive,
        now: verbNow,
        canSnare: (stv.unlockedTalents?.['soulbind_snare'] ?? 0) > 0 && bound(alliesQuery.entities).length < squadCap,
        // Read at the start and again at the bind: another verb may spend from the bar while the channel runs.
        canPay: !!GameMethods.powers || barPays(SNARE_COST), // binding is free where the fire is the Heart's alone
        targetId: snareTargetId,
      });
      soulbindSMRef.current = ssm;
      if (saction === 'short' || saction === 'unpaid') emberShort = true;
      if (saction === 'unpaid') {
        clearSnareState();
      } else if (saction === 'bind') {
        if (!GameMethods.powers) stv.spendEmber(SNARE_COST); // canPay above read the bar with nothing spent since
        const caught = ssm.targetId ?? snareTargetId;
        const ally = caught !== null && GameMethods.captureMob ? GameMethods.captureMob(caught) : null;
        if (ally) {
          emit(EVENTS.verbUsed, 'snare');
          // the jade re-tint: lerp the body color 45% toward the SOULBIND identity (design §2)
          ally.color = new THREE.Color(ally.color).lerp(new THREE.Color(SOULBIND_JADE), 0.45).getStyle();
          if (stv.playSpatialSound) stv.playSpatialSound('bind', [ally.position.x, ally.position.y, ally.position.z], 1, 25);
          fireBindCeremony(ally.position); // the jade halo — a creature JOINS you (feel pass)
        }
        clearSnareState();
      } else if (ssm.channeling && snareTarget) {
        writeSnareState({
          channeling: true, targetId: snareTargetId,
          progress: Math.min((verbNow - ssm.channelStart) / SNARE_CHANNEL_SEC, 1),
          from: { x: camera.position.x, y: camera.position.y - 0.25, z: camera.position.z },
          to: { x: snareTarget.position.x, y: snareTarget.position.y + 0.4, z: snareTarget.position.z },
        });
      } else {
        clearSnareState();
      }

      // S2-B3-M6: FUSE — the X key's second life via a deterministic arbiter: a valid SNARE
      // target WINS; with none, holding X by two bound creatures braids them into a hybrid.
      // The channel only STARTS when fusion CAN complete (a recipe for the pair near the player) and the bar pays.
      let fusePair = null;
      if (!snareTargetId && bound(alliesQuery.entities).length >= 2) {
        const pp = stv.playerPosition;
        if (pp) {
          const near = bound(alliesQuery.entities)
            .map((e) => ({ e, d: (e.position.x - pp.x) ** 2 + (e.position.z - pp.z) ** 2 }))
            .filter((o) => o.d <= FUSE_RADIUS * FUSE_RADIUS)
            .sort((a, b) => a.d - b.d);
          if (near.length >= 2) fusePair = [near[0].e, near[1].e];
        }
      }
      const { sm: fsm, action: faction } = decideFuse(fuseSMRef.current, {
        fuseEdge: snareEdge, // the same key edge; the arbiter above kept it exclusive
        active: inputLive,
        alive: stv.isAlive,
        now: verbNow,
        canStart: !!fusePair && !!lookupHybrid(fusePair[0].baseType || fusePair[0].type, fusePair[1].baseType || fusePair[1].type),
        canPay: !!GameMethods.powers || barPays(FUSE_COST),
        pairKey: fusePair ? fuseKey(fusePair[0].id, fusePair[1].id) : null,
      });
      fuseSMRef.current = fsm;
      if (faction === 'short' || faction === 'unpaid') {
        emberShort = true;
      } else if (faction === 'fuse' && fusePair) {
        const hy = applyFusion(ecs, fusePair[0], fusePair[1]);
        if (hy) {
          if (!GameMethods.powers) stv.spendEmber(FUSE_COST); // only for a hybrid made; canPay above read the bar with nothing spent since
          if (stv.playSpatialSound) {
            // the bind chime down-pitched = the v1 fuse swell (deliberate reuse; M7 may upgrade)
            stv.playSpatialSound('bind', [hy.position.x, hy.position.y, hy.position.z], 0.7, 25);
            // music-motif v2: a soul JOINS — the fuse is SOULBIND's signature (rare by its 50-ember price)
            stv.playSpatialSound('motifSoulbind', [hy.position.x, hy.position.y, hy.position.z], 1, 40);
          }
          fireBindCeremony(hy.position); // the halo marks the hybrid's birth too
        }
      } else if (fsm.channeling && fusePair) {
        // the tether doubles as the fusion thread — drawn BETWEEN the two creatures
        writeSnareState({
          channeling: true, targetId: fusePair[0].id,
          progress: Math.min((verbNow - fsm.channelStart) / FUSE_CHANNEL_SEC, 1),
          from: { x: fusePair[0].position.x, y: fusePair[0].position.y + 0.4, z: fusePair[0].position.z },
          to: { x: fusePair[1].position.x, y: fusePair[1].position.y + 0.4, z: fusePair[1].position.z },
        });
      }

      // ELEMANCER (S2-B4-M5): the imbue LATCH — Z arms the next cast (talent- and ember-gated), and
      // death or released input drops the stance. The CONSUME is not decided here: it belongs to
      // triggerSpellCast, which is the call that spawns the projectile that reads the element. Deciding
      // it here meant deciding it one frame after the projectile had already been built. `castFired` is
      // therefore always false on this path — the frame loop cannot observe a cast that has, by
      // construction, already resolved its own latch.
      const imbueIn = input.imbue;
      const imbueEdge = imbueIn && !prevImbueRef.current;
      prevImbueRef.current = imbueIn;
      const { sm: ism, action: iaction } = decideImbue(imbueSMRef.current, {
        imbueEdge,
        castFired: false,
        active: inputLive,
        alive: stv.isAlive,
        canIgnite: (stv.unlockedTalents?.['elemancer_imbue'] ?? 0) > 0,
        owned: (stv.unlockedTalents?.['elemancer_imbue'] ?? 0) > 0,
        canPay: barPays(IMBUE_COST),
      });
      imbueSMRef.current = ism;
      if (iaction === 'arm') stv.setImbueArmed(true);
      else if (iaction === 'disarm') stv.setImbueArmed(false);
      else if (iaction === 'short') emberShort = true;
    }
    if (emberShort) notifyDenied('no-ember');

    // Phase 29: Freeze physics body on death to prevent void-falling loops and camera jitter
    const isPlayerAlive = useGameStore.getState().isAlive;
    if (!isPlayerAlive) {
      cancelHeavy(); // a heavy's charge dies with the player (this branch returns before the input checks below)
      endString(); // and so does the light string, with any buffered press
      blowsRef.current.length = 0; // and a heavy blade still on its way down
      resetStance(); // and so does the stance: no fight carries across a respawn
      playerFight.afoot(false); // nor the blow that killed, half felt
      dropMotion(); // every dead frame: the blow that killed shoves after it has
      transformCamRef.current.active = false; // a form's view behind the body ends with it
      rigidBodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
      const translation = rigidBodyRef.current.translation();
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, translation.x, 0.85);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, translation.y + EYE_HEIGHT_M, 0.85);
      camera.position.z = THREE.MathUtils.lerp(camera.position.z, translation.z, 0.85);
      return;
    }

    // M5: per-form locomotion re-skin. Read the form transiently (Game-Loop-Isolation — never a
    // subscription in useFrame); human (null) = the identity (all mults 1). `loco` is reused at the
    // jump + gravity sites below.
    const locoState = useGameStore.getState();
    const mounted = rideLoco(); // in the saddle (src/pets/ride.ts), null on foot
    const loco = mounted ?? GameMethods.powers?.strides() ?? formLocomotion(locoState.beastFormActive ? locoState.activeBeastForm : null);
    const now = performance.now();
    const walkMult = heavyWalkMult(now) * stringWalkMult(now); // charging a heavy, or throwing a swing, slows the walk
    const speed = moveSpeed(loco) * walkMult;
    const currentTrans = rigidBodyRef.current.translation();
    // COMBAT STANCE (game/combatStance.js): once a fight is joined you cannot outwalk it. One transient step per frame
    // (Game-Loop-Isolation), through the seam stanceFrame: the player's height is the point the AI worker strikes from,
    // so the stance and the worker agree on which mobs can reach the player, and the away vector is measured from this
    // frame's body, the point the frame's step starts from.
    // nextTranslation, not translation: a move given on a frame that took no world step is where this one starts from
    // (game/kinematicMove.js). The seam reads the world clock itself, so a pause holds the fight.
    const stance = stanceFrame(mobsQuery.entities, rigidBodyRef.current.nextTranslation(), delta);

    // Void Skyfall Guard: if player clips/falls through floor into the void, reset (game/spawnPlacement.js)
    if (spawnPosSet.current && isVoidFall(currentTrans.y)) {
      console.warn('Player fell into void; teleporting to safety.');
      returnToSpawn(world, rigidBodyRef.current, camera, EYE_HEIGHT_M, spawnRefs); // the respawn's way: the camera goes too
      dropMotion();
      return;
    }

    // Freeze player in sky until world is built to prevent falling through floor
    if (!isWorldBuiltRef.current) {
      resetTravel(travel);
      underRef.current = false;
      rigidBodyRef.current.setTranslation({ x: 0, y: SPAWN_FREEZE_Y, z: 0 }, true);
      rigidBodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
      return;
    } else if (!spawnPosSet.current || useGameStore.getState().resumeSpawn) {
      resetTravel(travel); // a load in flight lands on its feet
      underRef.current = false; // and one under water, or a rise from a death there, waits in the air
      const store = useGameStore.getState();
      // 0. a LOADED save (the World Manager's Load, or the context-loss reload) stands the player where they were saved,
      //    once that column's colliders exist (game/spawnPlacement.js resolveResumeSpawn); a load in play enters here too,
      //    and the body is held until the new world's column is in. The camera goes there while it waits: chunk streaming
      //    follows it. Until the old world's wipe has committed the probe is not asked (store worldReloading).
      if (store.resumeSpawn) {
        const r = store.resumeSpawn;
        const probe = store.worldReloading ? null : store.getMobGroundLevel;
        // Which chunks have answered: the placed-cell registry's, which Terrain.jsx tells each chunk mesh that lands.
        const answered = GameMethods.placedCells?.answered;
        const probeY = probe ? resumeColumnProbe(probe, answered, r) : null;
        // A saved column with nothing in it, once its chunks have answered: the spot beside it (resumeBesideEmptyColumn).
        const beside = probe && !Number.isFinite(probeY) ? resumeBesideEmptyColumn(probe, answered, r) : null;
        const resume = resolveResumeSpawn(r, probeY, resumeWaitRef.current, delta, beside);
        if (resume.hold) {
          resumeWaitRef.current += delta;
          rigidBodyRef.current.setTranslation({ x: r.x, y: r.y, z: r.z }, true);
          rigidBodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
          camera.position.set(r.x, r.y + EYE_HEIGHT_M, r.z);
          return;
        }
        useGameStore.setState({ resumeSpawn: null }); // one-shot: placed, or given up for the origin spawn below
        resumeWaitRef.current = 0;
        if (resume.place) {
          // Where the base capsule stands clear nearest the saved centre (game/formFit.js fitLoadedSpot): a save on disk
          // can hold a spot in a wall or under the ground (the old Save button's rounded camera).
          // The collider goes with it (game/kinematicMove.js placeBody): the next frame sweeps from the fitted spot, not
          // from the held one in the wall.
          const at = fitLoadedSpot(world, rapier, rigidBodyRef.current, resume.place, store.getMobGroundLevel, { unindexed: GameMethods.placedCells?.unindexed() });
          placeBody(world, rigidBodyRef.current, at);
          rigidBodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
          camera.position.set(at.x, at.y + EYE_HEIGHT_M, at.z);
          spawnPosSet.current = true;
          return;
        }
        returnToSpawn(world, rigidBodyRef.current, camera, EYE_HEIGHT_M, spawnRefs); // its ground never came: home, its whole wait again
        return;
      }
      // The physics raycast over the four columns the spawn stands across, placed blocks and terrain alike: the
      // spawn-ground DECISION (bounded probe wait + y=60 fallback + the physicsY<=15 reject) lives in
      // game/spawnPlacement.js (spawnCornerGround, resolveSpawnGround). KEVIN-FIX C1. The placed blocks of the
      // column are not read on their own: that read counted a mined cell as ground and stood the player a block too
      // low, inside it.
      // A respawn at a light stands on the column beside it (game/spawnPlacement.js anchorGround), and waits over it.
      const anchor = spawnAnchorRef.current;
      const probe = store.getMobGroundLevel;
      const ground = probe ? anchorGround(probe, anchor) : null;
      const spawn = resolveSpawnGround(null, ground ? ground.y : null, spawnProbeWaitRef.current, !!probe, delta);
      if (spawn.incFails) spawnProbeWaitRef.current += delta;
      if (spawn.retry) {
        rigidBodyRef.current.setTranslation(spawnHold(anchor), true);
        rigidBodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
        return; // Wait for next frame (the streamer is loading origin chunks)
      }

      // Player center 1.2 above ground (instant land), the collider with it: the next frame sweeps from here, not from
      // the sky the body waited in (game/kinematicMove.js placeBody). A wait that ran out stands on the nearest ground
      // that answers, before any blind drop, clear of every column the body's capsule reaches in the shape it has now: a
      // beast form outlives the void guard's reset (game/spawnPlacement.js spawnSpot).
      const capsule = rigidBodyRef.current.collider(0);
      const at = spawnSpot(spawn, probe, { halfHeight: capsule.halfHeight(), radius: capsule.radius() }, anchor ? (ground || anchor) : undefined);
      placeBody(world, rigidBodyRef.current, { x: at.x, y: at.y, z: at.z });
      rigidBodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);

      // Cancel skyfall lerp transition: set camera position instantly
      camera.position.set(at.x, at.y + EYE_HEIGHT_M, at.z);

      spawnPosSet.current = true;
      spawnAnchorRef.current = null; // spent: the next spawn without a light is the origin's
      if (at.blind) Object.assign(blindFollowRef.current, { left: SPAWN_PROBE_MAX_SEC, anchor }); // dropped over ground that never answered: followed as long again
      return;
    }

    // A BODY LEFT IN THE ROCK IS STOOD CLEAR WHERE IT IS, never sent to the origin: after the spawn's blind drop, on the
    // corner's ground once it answers (game/spawnPlacement.js followBlindDrop); anywhere else, once its centre has read
    // solid for a fifth of a second (game/stuckInRock.js). The collider goes with the body (game/kinematicMove.js
    // placeBody) and the fall it carried is dropped.
    {
      const store = useGameStore.getState();
      const body = rigidBodyRef.current;
      let standAt: (Point & { by?: string }) | null = null;
      if (blindFollowRef.current.left > 0) {
        const c = body.collider(0);
        const follow = blindFollowRef.current;
        const ground = store.getMobGroundLevel ? anchorGround(store.getMobGroundLevel, follow.anchor) : null;
        const y = followBlindDrop(follow, ground ? ground.y : null, currentTrans, c.halfHeight() + c.radius(), delta, spawnHold(follow.anchor));
        if (ground && y !== null) standAt = { x: ground.x, y, z: ground.z };
      }
      // The cells it reads are the land's: on a deck that moves (game/movingGround.js) they are nothing to go by.
      if (!standAt && !travel.ride.on && store.getMobGroundLevel) standAt = stuckInRock(stuckWatchRef.current, world, rapier, body, delta, store.getMobGroundLevel, GameMethods.placedCells?.unindexed());
      if (standAt) {
        // The fit's last resort stands the body on its column's top through whatever rock is over it: said apart.
        console.warn(standAt.by === 'column' ? 'Player was in the rock; stood on its column\'s top, through the rock over it.' : 'Player was in the rock; stood clear where they were.');
        placeBody(world, body, standAt);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        velocityY.current = 0;
        camera.position.set(standAt.x, standAt.y + EYE_HEIGHT_M, standAt.z);
        return;
      }
    }
    if (isNaN(velocityY.current) || isNaN(currentTrans.y)) {
      console.error('Physics corrupted', velocityY.current, currentTrans);
    }

    // A per-frame "defensive" rebind of applyImpulse stood here and was DELETED 2026-08-11: it could
    // never run. @react-three/rapier hands back the RAW @dimforge RigidBody, which declares applyImpulse
    // on its prototype, so `!rigidBodyRef.current.applyImpulse` is false whether or not the mount
    // override above ran -- 60 truthiness tests a second that no state could satisfy. Worse, being
    // prototype-satisfied means a genuinely MISSED mount bind would route boss knockback into rapier's
    // native applyImpulse, which is inert on a kinematicPosition body, and this "repair" would not
    // notice. A guard that cannot fire is not insurance; it is a claim that something is handled.

    const isLocked = inputLive;

    // Handle dodge roll state machine
    const dodge = dodgeStateRef.current;
    // The dodge answers the hands, so its cooldown runs on the frame clock through a hitstop or a slow-mo, where the
    // Aspects' run on the world's: a dodge pressed inside a freeze (a perfect dodge's own, the dragon's tell) still rolls.
    const nowTime = state.clock.elapsedTime;
    // A heavy's charge dies with the input (a release then throws nothing); death is handled above.
    const asBeast = !!locoState.beastFormActive;
    if (!isLocked || asBeast !== asBeastRef.current) cancelHeavy(); // so does a form put on or off mid-charge
    asBeastRef.current = asBeast;
    if (!isLocked || asBeast) {
      endString(); // the light string is the human sword's: lost input or a form ends it, buffered press and all
    }
    const heavyReady = isHeavyReady(performance.now());
    if (heavyReady && !heavyReadyRef.current) useGameStore.getState().playSpatialSound?.('heavyReady', currentTrans, 0.7, 8);
    heavyReadyRef.current = heavyReady;

    if (isLocked && input.dodge) {
      // Edge-trigger: consume the dodge intent so one press = one dodge.
      setIntent('dodge', false);

      // Check cooldown
      if (!dodge.isActive && nowTime - dodge.lastDodgeTime >= dodge.cooldown) {
        // Dodge direction (pure — game/dodge.js): planar basis from the camera + the move intents,
        // forward when no directional input. Byte-equivalent to the prior inline THREE math.
        const cameraDir = new THREE.Vector3();
        aheadOnScreen(camera.getWorldDirection(cameraDir));
        const dodgeDir = dodgeDirection(cameraDir.x, cameraDir.z, {
          moveF: isLocked && input.moveF,
          moveB: isLocked && input.moveB,
          moveL: isLocked && input.moveL,
          moveR: isLocked && input.moveR,
          stick: isLocked ? input.stick : null,
        });

        cancelHeavy(); // a dodge drops a heavy's charge
        cancelIntoDodge(performance.now()); // and keeps the light string alive (an open window restarts; the step is kept)
        // Initialize dodge
        dodge.isActive = true;
        dodge.timeElapsed = 0;
        dodge.direction.set(dodgeDir.x, 0, dodgeDir.z);
        dodge.lastDodgeTime = nowTime;
        emit(EVENTS.verbUsed, 'dodge');
        if (playerFight.ready && !asBeast) playerFight.dodge(dodgeDir.x, dodgeDir.z);

        // Set invincible callback in store
        useGameStore.setState({
          isPlayerInvincible: () => isDodgeInvincible(dodge.isActive, dodge.timeElapsed, dodge.iframeDuration)
        });

        // Trigger spatial audio
        useGameStore.getState().playSpatialSound?.('swing', currentTrans, 1.4, 15);

        // Trigger camera shake
        if (useGameStore.getState().triggerCameraShake) {
          useGameStore.getState().triggerCameraShake(0.5);
        }

        // PERFECT DODGE (game/perfectDodge.js): pressed in the last moments of a nearby mob's windup, its strike
        // never lands and it staggers — open to a 1.5x riposte. The dodge is refunded, so perfect dodges chain. The
        // dragon is a target too while it fights (game/bossCombat.js withBossTarget: its bite and dive-bite are
        // parryable; a new list only here, at a dodge's start).
        const perfect = applyPerfectDodge(withBossTarget(mobsQuery.entities), currentTrans, worldNow());
        if (perfect.length > 0) {
          dodge.lastDodgeTime = nowTime - dodge.cooldown;
          emit(EVENTS.verbUsed, 'perfectDodge');
          GameMethods.powers?.parried(mobsQuery.entities.find((m) => perfect.includes(m)) ?? null);
          const st = useGameStore.getState();
          if (!playerFight.ready) st.triggerHitstop?.(PERFECT_HITSTOP_MS);
          for (const m of perfect) {
            if (playerFight.ready) { playerFight.slipped(m); continue; }
            st.triggerGPUSparks?.(new THREE.Vector3(m.position.x, m.position.y + 0.8, m.position.z), '#d8f4ff', 22, 'lightning');
          }
          st.playSpatialSound?.('parry', currentTrans, 1.2, 20);
          GameMethods.spawnPerfectText?.(perfect[0].position);
        }
      }
    }

    // The body's own time: what holds the world, a hitstop or the pause, holds a jump, a roll and a shove where they are,
    // and they go on from there. Read after the roll, since a perfect one starts its freeze. The view runs on `delta`.
    const bodyDt = isWorldPaused() ? 0 : delta * worldTimeScale(performance.now(), useGameStore.getState().hitstopUntil);

    // THE LIGHT STRING's buffered press (game/meleeString.js) fires the frame its cooldown ends. Lost input, a form and
    // death have already ended the string above, so a press buffered before them fires nothing.
    const bufferedStep = takeBufferedSwing(performance.now());
    if (bufferedStep) triggerMeleeAttack({ bufferedStep });
    const blows = blowsRef.current;
    if (blows.length) {
      if (!isLocked || dodge.isActive) blows.length = 0; // a roll, or input lost, drops the blow on its way down
      else for (const b of blows.splice(0)) { if (performance.now() >= b.at) landBlow(b.s); else blows.push(b); }
    }

    // W3 M-HUD.2: Mirror the Aspect/dodge cooldown timers into the store ~6.7x/s so the HUD ability bar
    // can sweep them WITHOUT reading these component-local SM refs (Game-Loop-Isolation: a throttled
    // setState, never per-frame React state). The Aspect SMs read the world clock's seconds (`verbNow`) and the dodge
    // ref the frame clock's (`nowTime`), each passed in its own domain to `buildCooldownMirror`.
    // owned flags come from unlockedTalents (the same gate the SM canEnter/canGrab/canSnare checks use).
    if (nowTime - _lastCdMirror.current > 0.15) {
      _lastCdMirror.current = nowTime;
      const t = useGameStore.getState().unlockedTalents || {};
      useGameStore.getState().setAbilityCooldowns(buildCooldownMirror({
        now: verbNow,
        dodgeNow: nowTime,
        voidhand: voidhandSMRef.current,
        soulbind: soulbindSMRef.current,
        beast: beastSMRef.current,
        dodge: dodgeStateRef.current,
        owned: {
          grab: (t['voidhand_grasp'] ?? 0) > 0,
          snare: (t['soulbind_snare'] ?? 0) > 0,
          roar: true,
          imbue: (t['elemancer_imbue'] ?? 0) > 0,
        },
      }));

      // W3 M-HUD.7: mirror the looked-at mob/NPC for the HUD TargetFrame nameplate. Reuses the EXACT
      // aim performVerb uses for aimedMobDist (input/aimContext.ts aimedMobs, off
      // the true, unflattened look dir) and picks the NEAREST. JSON-safe + transient store
      // write (Game-Loop-Isolation); null when nothing is aimed at. Same ~150ms throttle as the
      // cooldown mirror above (piggybacks _lastCdMirror).
      const _aimDir = new THREE.Vector3();
      camera.getWorldDirection(_aimDir);
      const _aimPos = swingOrigin(currentTrans, new THREE.Vector3()); // performVerb's aim apex
      let _aimed = null;
      let _aimedDist = Infinity;
      for (const m of aimedMobs(GameMethods, _aimPos, _aimDir)) {
        if (!m || m.health <= 0) continue;
        const d = _aimPos.distanceTo(m.position);
        if (d < _aimedDist) { _aimedDist = d; _aimed = m; }
      }
      useGameStore.getState().setTargetEntity(_aimed
        ? { id: _aimed.id, type: _aimed.type, npcName: _aimed.npcName, nameKey: _aimed.nameKey, role: _aimed.role, health: _aimed.health, maxHealth: _aimed.maxHealth, isAlly: !!_aimed.isAlly, elite: _aimed.elite ?? null }
        : null);
      // The crosshair's state (input/reticle.js): what a left click would do from this aim, by the click's own builder.
      const _rs = useGameStore.getState();
      setReticle(isInputLive(_rs, getInput().active)
        ? reticleState(aimContext({ camera, body: rigidBodyRef.current, store: _rs, methods: GameMethods, now: performance.now(), forcePlace: getInput().forcePlace }).ctx)
        : 'none');
    }

    // Set up robust player physics exclusions to prevent self-collision
    const self = rigidBodyRef.current, playerHandle = self.handle;
    const filterPredicate: Sees = (collider) => {
      const parent = collider.parent();
      return !parent || parent.handle !== playerHandle;
    };

    // Ground from the controller's last sweep, kept only where a walkable face bears the capsule (game/grounding.js): the
    // controller's own flag counts a wall, and every reader below (the jump, the coyote time, the glue) takes this one.
    const nowSec = performance.now() / 1000;
    const standsOn = (steepest: number) => !controllerRef.current ? null
      : groundUnder(controllerRef.current, world, self, self.collider(0), filterPredicate, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, steepest);
    // On the ship it is her planks (src/ship/deck.ts), which move and no sweep is made of.
    let aboard = GameMethods.ship?.footing() ?? null;
    const under = aboard ? null : standsOn(MAX_SLOPE_CLIMB_RAD);
    const walkable = aboard ? aboard.grounded : under !== null;
    // Out of the water the player hauls up a bank a walker could not climb, and keeps that grip till the ground is level enough.
    const hauling = !aboard && nowSec < haulRef.current;
    const ground = under ?? (hauling ? standsOn(HAUL_OUT_RAD) : null);
    const isGrounded = walkable || ground !== null;
    if (isGrounded && !walkable) haulRef.current = nowSec + HAUL_OUT_S;
    if (hauling !== haulsRef.current) {
      haulsRef.current = hauling;
      controllerRef.current?.setMaxSlopeClimbAngle(hauling ? HAUL_OUT_RAD : MAX_SLOPE_CLIMB_RAD);
    }
    // What moves under the player moves first (game/movingGround.ts), and turns their view with it.
    const ride = travel.ride;
    ride.world = world;
    noteRide(ride, ground, delta);
    stepCarriers(state.clock.elapsedTime, worldDelta(frameDelta));

    // W4 game-feel: maintain coyote + jump-buffer timestamps (seconds; pure refs, no React state).
    deeds.grounded = isGrounded;
    deeds.dodging = dodge.isActive;
    GameMethods.powers?.dodging(dodge.isActive);
    if (isGrounded) lastGroundedAtRef.current = nowSec; // refresh the coyote anchor each grounded frame
    // DEEP WATER (game/swim.js): the face the running mission says stands over this column, or else the sea's or a river's.
    // The body's own lower end is what the water holds, whatever shape it wears. Nobody dives in a mission's room: its doors
    // open to the height the water is called to. A hull overhead (the ship's, a kinematic body) is no roof: the sea is under it.
    const roomFace = GameMethods.mission?.waterFace(currentTrans.x, currentTrans.y, currentTrans.z) ?? null;
    const waterFace = roomFace ?? (aboard ? null : openWaterFace(currentTrans.x, currentTrans.y, currentTrans.z,
      (up) => !!world.castRay(new rapier.Ray(currentTrans, UP), up, true, rapier.QueryFilterFlags.ONLY_FIXED, undefined, undefined, self, filterPredicate)));
    const swimCapsule = rigidBodyRef.current.collider(0);
    const feetY = currentTrans.y - (swimCapsule ? swimCapsule.halfHeight() + swimCapsule.radius() : 0.9);
    // A wave over ground that stands clear of the resting sea (a pier, the ice) washes past and lifts nobody off it.
    const swimming = waterFace !== null && isSwimming(feetY, isGrounded && roomFace === null ? Math.min(waterFace, SEA_LEVEL) : waterFace, isGrounded, wetRef.current.on);
    const dives = roomFace === null && !mounted; // a rider looks down at the water all the time, and a mount keeps its head out
    const diving = swimming && dives && isDiving(feetY, waterFace);
    wetRef.current.on = swimming;
    if (!swimming) wetRef.current.face = NaN;
    if (swimming) {
      const wet = wetRef.current, play = useGameStore.getState().playSpatialSound;
      if (nowSec - wet.at > 1) { // a wave that sets the feet down for a moment is no second splash
        play?.('splash', [currentTrans.x, waterFace, currentTrans.z], 1, 14);
        wet.stroke = nowSec;
        if (dives && isLocked) sayHowToSwim();
      } else if (!diving && nowSec - wet.stroke > STROKE_S && Math.hypot(planarVelRef.current.x, planarVelRef.current.z) > 2) {
        play?.('splash', [currentTrans.x, waterFace, currentTrans.z], 1.4, 0.35);
        wet.stroke = nowSec;
      }
      wet.at = nowSec;
      haulRef.current = nowSec + HAUL_OUT_S;
    }

    // jump-buffer: stamp the RISING edge of the jump intent so a slightly-early press still fires on land.
    // Not one made in a panel, whose close would jump.
    if (input.jump && !prevJumpIntentRef.current && isLocked) lastJumpPressRef.current = nowSec;
    prevJumpIntentRef.current = !!input.jump;

    // Phase 23: Ledge Parkour Climb/Vault System
    if (!isGrounded && !aboard && isLocked && input.moveF && velocityY.current <= 2.0 && controllerRef.current) {
      const cameraDir = new THREE.Vector3();
      aheadOnScreen(camera.getWorldDirection(cameraDir));
      const lookDir = new THREE.Vector3(cameraDir.x, 0, cameraDir.z).normalize();
      
      const chestRayStart = { x: currentTrans.x, y: currentTrans.y - 0.2, z: currentTrans.z };
      const rayDirection = { x: lookDir.x, y: 0, z: lookDir.z };
      
      const chestRay = new rapier.Ray(chestRayStart, rayDirection);
      const chestHit = world.castRay(
        chestRay,
        0.8,
        true,
        rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, // the debris is no ledge (see the controller's sweep below)
        undefined,
        undefined,
        rigidBodyRef.current,
        filterPredicate
      );

      if (chestHit) {
        const headRayStart = { x: currentTrans.x, y: currentTrans.y + 0.8, z: currentTrans.z };
        const headRay = new rapier.Ray(headRayStart, rayDirection);
        const headHit = world.castRay(
          headRay,
          1.0,
          true,
          rapier.QueryFilterFlags.EXCLUDE_DYNAMIC,
          undefined,
          undefined,
          rigidBodyRef.current,
          filterPredicate
        );

        if (!headHit) {
          // Ledge detected! Perform vault boost.
          // M5 review [C]: the ledge-vault is DELIBERATELY form-INVARIANT (not x loco.jumpMult) — a
          // traversal-reliability / kid-floor choice (every form mantles a ledge identically). Per-
          // form mobility lives in the primary jump (x jumpMult); revisit if Kevin wants form-vault feel.
          velocityY.current = VAULT_VELOCITY;
          foldTravel(travel); // a kite flown at a ledge folds there and its player climbs up
          
          // Apply a gentle forward push to land on top
          knockbackVelocity.current.x = lookDir.x * 3.5;
          knockbackVelocity.current.z = lookDir.z * 3.5;
          
          // Play a premium vault audio sound
          const store = useGameStore.getState();
          if (store.playSpatialSound) {
            store.playSpatialSound('swing', currentTrans, 1.2, 10);
          }
        }
      }
    }

    // Handle jumping & gravity (W4 coyote-time + jump-buffer, ADDITIVE over the original grounded jump).
    // `groundedPress` is the EXACT original condition (isGrounded && jump) so held-Space bunny-hop is
    // preserved byte-identically (OS key-repeat re-raises the consumed intent each frame). `gracePress`
    // only ADDS forgiveness — a ledge-edge jump (coyote: <=COYOTE_TIME after leaving ground) or a slightly-
    // early press (buffer: queued <=JUMP_BUFFER before landing) — guarded by velocityY<=~0 so it can never
    // become an air double-jump. The grace path is a strict SUPERSET: it never suppresses a jump the
    // original allowed, so this cannot regress existing movement (the FEEL of the windows is Kevin's call).
    const groundedPress = isGrounded && input.jump;
    const gracePress = velocityY.current <= 0.001
      && coyoteOk(isGrounded, nowSec, lastGroundedAtRef.current, COYOTE_TIME)
      && bufferOk(lastJumpPressRef.current, nowSec, JUMP_BUFFER);
    const jumps = !swimming && isLocked && !dodge.isActive && !(playerFight.ready && playerFight.lies) && (groundedPress || gracePress);
    // A blow's own freeze holds the leap it gives until the body can move.
    const lofted = isWorldFrozen() ? null : loftRef.current;
    if (lofted !== null) loftRef.current = null;
    if (lofted !== null && !swimming) {
      velocityY.current = lofted;
      lastGroundedAtRef.current = 0;
    } else if (swimming) {
      const hop = isLocked && !dodge.isActive && !!input.jump;
      const wet = wetRef.current, gaze = isLocked && input.moveF ? camera.getWorldDirection(_look).y : 0, wave = bodyDt > 0 && Number.isFinite(wet.face) ? (waterFace - wet.face) / bodyDt : 0;
      wet.face = waterFace;
      wet.dives = divesNow(wet.dives, feetY, waterFace, gaze);
      velocityY.current = dives ? openWaterVelocity(velocityY.current, feetY, waterFace, hop, gaze, bodyDt, wave, wet.dives) : swimVelocity(velocityY.current, feetY, waterFace, hop, bodyDt, wave);
      if (hop && !diving) { setIntent('jump', false); lastJumpPressRef.current = null; } // held under water, it is the way up
    } else if (jumps) {
      velocityY.current = jumpVelocity(loco); // M5: hawk hops higher (low-gravity), bull/golem lower
      useGameStore.getState().playSpatialSound?.('jump', [camera.position.x, camera.position.y, camera.position.z], 1, 6); // locomotion-audio: jump cue
      // Consume the live intent (OS key-repeat re-raises it -> bunny-hop) + the buffer/coyote stamps so one
      // press = one jump (no buffer re-fire next frame, no second coyote hop in the same window).
      setIntent('jump', false);
      lastJumpPressRef.current = null;
      lastGroundedAtRef.current = 0;
    } else if (isGrounded) {
      // Small downward force to stay glued to slopes and stairs
      velocityY.current = GLUE_VELOCITY;
    } else {
      // Apply gravity over time (clamped at terminal velocity) — game/locomotion.js
      velocityY.current = applyGravity(velocityY.current, loco.gravityMult * (GameMethods.powers?.floats() ? 0.42 : 1), bodyDt);
      if (playerFight.drop) velocityY.current = Math.min(velocityY.current, -19); // a leap's blow drags its owner down
    }

    // THE KITE (src/travel/travel.js): a jump press in the air opens it, and while it is open its velocity replaces the
    // walk's and gravity's below.
    // As the dragon the player flies (powers/form.ts), with the kite and the hook put by.
    const wings = aboard?.steering ? null : GameMethods.powers?.flies(camera.rotation.y, camera.rotation.x, isLocked, swimming, bodyDt);
    const trip = wings ? handsFull(travel, input) ?? { on: true, vel: wings } : aboard?.steering ? handsFull(travel, input) : travelPlayer(travel, {
      over: aboard?.over, dt: delta, grounded: isGrounded || swimming, face: waterFace, live: isLocked, jumped: jumps, input, world, rapier, body: rigidBodyRef.current, filter: filterPredicate, camera, pos: currentTrans,
      vx: planarVelRef.current.x + knockbackVelocity.current.x, vy: velocityY.current, vz: planarVelRef.current.z + knockbackVelocity.current.z,
    });
    if (trip) velocityY.current = trip.vel.y;
    if (trip?.on && aboard) { GameMethods.ship?.leave(); aboard = null; } // hauled or flown off her deck

    // Decay knockback velocity using exponential spring dampening
    knockbackVelocity.current.x *= Math.exp(-bodyDt * 8.0);
    knockbackVelocity.current.z *= Math.exp(-bodyDt * 8.0);
    if (Math.abs(knockbackVelocity.current.x) < 0.05) knockbackVelocity.current.x = 0;
    if (Math.abs(knockbackVelocity.current.z) < 0.05) knockbackVelocity.current.z = 0;

    let desiredVelX = 0;
    let desiredVelZ = 0;

    if (dodge.isActive) {
      // Progressively update dodge elapsed time
      dodge.timeElapsed += bodyDt;
      
      if (dodge.timeElapsed >= dodge.duration) {
        dodge.isActive = false;
        useGameStore.setState({ isPlayerInvincible: null });
      } else {
        // Juicy dodge speed curve.
        // M5 review [D]: the dodge i-frame burst is DELIBERATELY form-INVARIANT (not x loco.moveMult) —
        // an i-frame-fairness choice (a reliable defensive escape in every form, like the turnRate
        // omission). Per-form pace lives in the walk speed (x moveMult). Flag for Kevin if he wants a
        // form-paced dodge (comet far / golem short).
        const progress = dodge.timeElapsed / dodge.duration;
        const spd = dodgeSpeed(progress);
        desiredVelX = dodge.direction.x * spd;
        desiredVelZ = dodge.direction.z * spd;
        // W4: while dodging, the ramp is bypassed (burst velocity); keep the smoothed planar velocity in
        // sync with the dodge so the first post-dodge walk frame ramps from the real speed, not a stale 0.
        // Marked as a burst, so the stance lets the ramp decay it instead of cutting it to the retreat cap.
        planarVelRef.current = dodgeBurst(desiredVelX, desiredVelZ);
      }
    } else if (isLocked) {
      // Normal WASD movement — camera-relative planar velocity (pure, game/locomotion.moveVector),
      // then a W4 accel/decel ramp toward it (weight on start, crisp stop). Dodge is left INSTANTANEOUS
      // above (the i-frame burst must be immediate); only walking carries momentum.
      const cameraDir = new THREE.Vector3();
      camera.getWorldDirection(cameraDir);
      // A diver's stroke goes the way they look, so straight down leaves little of it along the ground.
      const along = diving && input.moveF ? Math.max(0.3, Math.hypot(cameraDir.x, cameraDir.z)) : 1;
      aheadOnScreen(cameraDir);
      const mv = moveVector(cameraDir.x, cameraDir.z, input, swimming ? speed * SWIM_SPEED * along : speed);
      // The stance's clamp, then the ramp (game/combatStance.js stanceWalk, the unit-tested seam): at w = 0 the clamp is
      // the identity, so travel keeps 14 m/s. The ramped velocity is what the KCC is fed below.
      const ramped = stanceWalk(mv, stance, loco, walkMult, planarVelRef.current, bodyDt);
      planarVelRef.current = ramped;
      desiredVelX = ramped.x;
      desiredVelZ = ramped.z;
    } else planarVelRef.current = STOPPED; // the walk ends with the input: no run left over to finish when it comes back
    if (mounted && !dodge.isActive && !trip?.on) {
      camera.rotation.order = 'YXZ';
      const { heading } = rideNow(), sight = rideSight();
      const v = stepRide(isLocked ? input : NO_KEYS, camera.rotation.y, bodyDt, landStands(currentTrans.x - Math.sin(heading) * sight, currentTrans.z - Math.cos(heading) * sight));
      const pace = swimming ? SWIM_SPEED : 1;
      desiredVelX = v.x * pace;
      desiredVelZ = v.z * pace;
      planarVelRef.current = dodgeBurst(desiredVelX, desiredVelZ);
    }
    if (trip?.on) {
      // A dodge in the air slips the kite sideways, with the roll's own i-frames.
      const slip = dodge.isActive ? 0.5 : 0;
      desiredVelX = trip.vel.x + desiredVelX * slip;
      desiredVelZ = trip.vel.z + desiredVelZ * slip;
      planarVelRef.current = dodgeBurst(trip.vel.x, trip.vel.z); // folded, the flight's speed runs down as a dodge's does
    }

    // THE FIGHT (fight/playerFight.ts): it says how much of the walk is left while a blow is thrown, and carries the body itself.
    const fights = playerFight.able && !asBeast && !mounted && !trip?.on && !swimming && !aboard?.steering && !GameMethods.fishing?.out();
    playerFight.afoot(fights);
    playerFight.grounded = isGrounded; playerFight.shell = ride.on; playerFight.rises = velocityY.current;
    playerFight.pool = swimming ? roomFace : null;
    playerFight.doing = swimming ? 'swim' : trip?.on ? (travel.mode && travel.mode !== 'climb' ? 'hang' : 'climb') : mounted ? 'ride' : ''; // with no mode, a ladder
    if (fights) {
      const held = isHeavyHeld() && performance.now() - lastAttackTime.current > 240;
      playerFight.charge(isLocked && held);
      if (!isLocked) playerFight.forget();
      const cap = rigidBodyRef.current.collider(0), soles = currentTrans.y - (cap ? cap.halfHeight() + cap.radius() : 0.9) - 0.05;
      if (isLocked && delta > 0) camera.rotation.y += followRef.current.step(camera.rotation, playerFight.opponent(), padHeld() !== null || byFinger(), delta);
      const f = playerFight.step(isWorldPaused() ? 0 : delta, { x: currentTrans.x, y: soles, z: currentTrans.z }, camera.rotation.y + Math.PI, camera.rotation.x, desiredVelX, desiredVelZ,
        delta > 0 ? bodyDt / delta : 1); // what freezes the world, the dragon struck, holds the swing with it
      if (!dodge.isActive) { desiredVelX *= f.walk; desiredVelZ *= f.walk; }
      if (delta > 0) { desiredVelX += f.x / delta; desiredVelZ += f.z / delta; }
    }

    // Combine keyboard input velocity and knockback
    const nextVelX = desiredVelX + knockbackVelocity.current.x;
    const nextVelZ = desiredVelZ + knockbackVelocity.current.z;

    // E-ter: kick the camera when the PLAYER is hit. Every other kick fires from the verb that caused it;
    // this one originates in the store (damagePlayer), which has no camera, so the controller polls the hit
    // stamp instead of subscribing — a reactive subscription here is exactly the Game-Loop-Isolation trap.
    // `isNewHit` is the edge detector: without it one hit would kick every frame until the next one.
    const lastHit = useGameStore.getState().lastHitDir;
    if (lastHit && isNewHit(seenHitRef.current, lastHit)) {
      seenHitRef.current = lastHit.t;
      cancelHeavy(); // a hit taken breaks a heavy's charge
      const _hf = new THREE.Vector3(); camera.getWorldDirection(_hf);
      if (!playerFight.ready) addKick(kickRef.current, localToWorldKick(_hf.x, _hf.z, hurtKick(lastHit.angle)));
    }

    // Calculate displacement vector
    const displacement = new THREE.Vector3(
      nextVelX * bodyDt,
      velocityY.current * bodyDt,
      nextVelZ * bodyDt
    );

    // S2-B1-M1: consume the one-shot beast-form ENTER swap HERE -- after every early-return
    // (capture/respawn/void-guard above), immediately before the collider(0) read -- so the in-place
    // setShape is ATOMIC with this frame's sweep (a frame that skips the sweep also skips the swap)
    // and NEVER runs under the visual-capture harness (capture early-returns at the top of useFrame).
    // setShape preserves the collider handle/index/groups -> no re-bind, ZERO voxel edits. The new capsule is placed
    // where it fits (game/formFit.js), so this frame's sweep starts clear; where nothing near fits any more (a block
    // placed since the roar's commit checked), the form is refused. (EXIT/restore is done imperatively by
    // syncFormSwap -- it must run even while the dead-window early-return is active.)
    if (pendingFormSwapRef.current && rapier && controllerRef.current) {
      const target = pendingFormSwapRef.current;
      pendingFormSwapRef.current = null;
      const paid = roarPaidRef.current;
      roarPaidRef.current = 0;
      if (enterFormFitted(world, rapier, rigidBodyRef.current, target, { unindexed: GameMethods.placedCells?.unindexed() })) {
        // defensive base reset (M1 forms never shove dynamics; the bull enables this in M5).
        if (controllerRef.current.setApplyImpulsesToDynamicBodies) {
          controllerRef.current.setApplyImpulsesToDynamicBodies(false);
        }
      } else {
        refuseFormSwap(useGameStore.getState(), { paid, transformCam: transformCamRef.current, notify: notifyDenied });
      }
    }

    // The Rapier KCC sweep and the frame's one kinematic write (game/kinematicMove.js: it also sweeps a move given on a
    // frame that took no world step, which a plain write would lose). The colliders made since the last world step (a
    // placed cell's stand-in, a rebuilt chunk) are ones the KCC's sweep cannot see yet, so the move is cut at them
    // (world/placedCellColliders.js). The block-break debris, the only dynamic bodies, is swept through: seen, a pile of
    // it is ground the capsule stands and stalls on for its 2 s.
    const collider = rigidBodyRef.current.collider(0);
    if (aboard) {
      const off = GameMethods.ship?.move(displacement, world, rigidBodyRef.current);
      if (off) { knockbackVelocity.current.x += off.x; knockbackVelocity.current.z += off.z; } // over her side, with her way on
    } else if (collider && controllerRef.current) {
      // moveKinematic answers for this frame's move and any the last step has not taken yet, so both are asked for.
      const rb = rigidBodyRef.current, was = rb.translation(), due = rb.nextTranslation();
      const g = rideDue(ride, was, due);
      const asked = { x: displacement.x + due.x - was.x - g.x, y: displacement.y + due.y - was.y - g.y, z: displacement.z + due.z - was.z - g.z };
      const moved = moveKinematic(rigidBodyRef.current, controllerRef.current, collider, displacement, filterPredicate, GameMethods.placedCells?.unindexed(),
        rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, ride);
      if (trip?.on) movedTravel(travel, moved, asked, delta);
      else if (mounted && Math.hypot(asked.x, asked.z) > 1e-4) rodeInto(Math.min(1, Math.hypot(moved.x, moved.z) / Math.hypot(asked.x, asked.z)), bodyDt);
      // A ceiling ends the rise; without this the head stays against it until gravity has run the jump down.
      if (!trip?.on && velocityY.current > 0 && asked.y > 1e-4 && moved.y < asked.y * 0.3) velocityY.current = 0;
    }

    // Phase 9: Dynamic FOV Momentum & Camera Bobbing
    const horizontalSpeed = Math.sqrt(nextVelX * nextVelX + nextVelZ * nextVelZ);
    
    // The motion setting (0 with reduced motion) scales all that moves the view and is not the player's own doing.
    const motion = Math.min(1, useGameStore.getState().juiceIntensity ?? 1);
    let targetFov = 75;
    if (trip?.on) targetFov = viewFov();
    else if (velocityY.current < -15) targetFov = 85; // falling fast
    else if (horizontalSpeed > 5) targetFov = 75 + (horizontalSpeed - 5) * 1.5; // moving fast

    camera.fov = THREE.MathUtils.lerp(camera.fov, 75 + (targetFov - 75) * motion, 0.1);
    camera.updateProjectionMatrix();

    const time = state.clock.elapsedTime;
    let bobOffset = 0;
    const walks = isGrounded && !swimming; // a diver on the bed takes no steps
    if (walks && horizontalSpeed > 1) {
      bobOffset = Math.sin(time * 15) * EYE_BOB_M * motion;
    }

    // Locomotion audio (interleave): surface-keyed footsteps in stride + a landing thud. Game-Loop
    // safe — transient getState() + stride/grounded refs, no React state. Audio-only (zero visual).
    {
      const sStore = useGameStore.getState();
      const px = camera.position.x, pz = camera.position.z;
      if (walks && horizontalSpeed > 1.2) {
        const stride = Math.max(0.28, 0.42 - horizontalSpeed * 0.01); // faster -> quicker steps
        if (time - lastStepRef.current > stride) {
          lastStepRef.current = time;
          const t = aboard ? 'wood' : footstepTypeAt(px, pz);
          sStore.playSpatialSound?.(`footstep:${t}`, [px, camera.position.y, pz], 1, 5);
        }
      }
      if (walks && !prevGroundedRef.current) { // landing edge -> a firmer footstep
        const t = aboard ? 'wood' : footstepTypeAt(px, pz);
        sStore.playSpatialSound?.(`land:${t}`, [px, camera.position.y, pz], 1, 8);
        lastStepRef.current = time;
        addKick(kickRef.current, KICK_PROFILES.land); // game-feel: landing dip (vertical; capture-immune via the follow-cam early-return)
      }
      prevGroundedRef.current = isGrounded;
    }

    // Phase 9: Camera Shake
    let shakeX = 0;
    let shakeY = 0;
    let shakeZ = 0;
    const store = useGameStore.getState();
    const trauma0 = shakeTrauma(); // module transient, not the store -- see game/cameraShakeChannel.js
    if (playerFight.able && afootRef.current) {
      // The fight's own springs carry it: a turn and a dip of the view, never the hero's place.
      const rose = trauma0 - quakeRef.current;
      if (rose > 0.01) {
        const [dx, dz] = shakeDir(), far = Math.hypot(dx, dz) || 1, c = Math.cos(camera.rotation.y), s = Math.sin(camera.rotation.y);
        playerFight.shake.quake(rose * SHAKE_WEIGHT_MAX, (dx * c - dz * s) / far, (-dx * s - dz * c) / far);
      }
      decayShake(delta);
      quakeRef.current = shakeTrauma();
    } else if (trauma0 > 0.01) {
      // SOTA game-feel: the decaying cameraShakeIntensity IS the "trauma" value -> shake magnitude scales
      // with trauma^2 (a light hit barely shakes, a crit PUNCHES), via seeded value-noise (game/trauma.js)
      // scaled by the global juiceIntensity dial. Seed off the wall clock (this block is below the
      // isCaptureMode early-return -> never in a baseline, so non-determinism here is fine). Quadratic
      // falloff + the dial replace the old flat linear Math.random jitter.
      const trauma = trauma0;
      const ji = store.juiceIntensity ?? 1;
      // M2 #9: bias the shake along the hit vector (set at trigger, preserved through decay) so a hit
      // lurches the camera away from the player toward the impact, not a direction-less jitter.
      const [dx, dz] = shakeDir();
      // SHAKE_WEIGHT_MAX squared undoes the weight->trauma mapping the store now applies, so a single
      // hit produces the EXACT offset that shipped; what changed is that trauma is bounded and stacks.
      const o = shakeOffset(trauma, performance.now() * 0.05, dx, dz, 0.55 * SHAKE_WEIGHT_MAX * SHAKE_WEIGHT_MAX * ji);
      shakeX = o.x;
      shakeY = o.y;
      shakeZ = o.z;
      decayShake(delta); // dt-driven falloff; snaps to 0 at the floor
    } else if (trauma0 > 0) {
      decayShake(delta);
    }
    // game-feel: per-verb camera kick (decaying impulse from the verb triggers), folded into the
    // camera-target offset alongside the shake. Below the isCaptureMode early-return -> never in a baseline.
    const kick = stepKick(kickRef.current, delta);

    // The view stands where this frame's move ends, not where the last world step left the body: the steps come at 60 Hz,
    // so on a faster screen the stepped body moves 23 cm on one frame and nothing on the next. What is drawn on the body
    // (a beast, the block in the void hand) stands there too, over Rapier's own interpolation, which runs a step behind
    // and unevenly between 60 Hz and its multiples. A teleport drops the move still owed, so nothing smears across one.
    const translation = rigidBodyRef.current.nextTranslation();
    playerVisualAnchorRef.current?.parent?.position.copy(translation);

    // S2-B1-M7a: while the third-person TRANSFORM-CAM window is active (roar reveal), OVERRIDE the FPV
    // follow with the behind+above reveal pose (easing FPV->TPV->FPV via the envelope). Transient ref
    // (Game-Loop-Isolation). The pose's f=0 endpoints ARE the FPV pose, so the move blends seamlessly.
    // (Capture mode never reaches here — the capture early-return precedes this; spawnBeastTransform
    // sets its own pose at M7d.) FPV combat aim/hit-reg is untouched — camera-only, ~1.2s.
    const tc = transformCamRef.current;
    if (tc.active) {
      const capsuleTop = collider ? collider.halfHeight() + collider.radius() : Infinity;
      const unindexed = GameMethods.placedCells?.unindexed();
      // W3-A B1: a form is held in third person. The reveal (below) pulls back as before; at its top, while a form is
      // charging or worn, the view holds a boom behind the body (game/transformCam.js) until the form ends, then comes
      // back to the eye. A transient store read (Game-Loop Isolation).
      const hold = useGameStore.getState();
      advanceTransformCam(tc, delta, hold.beastFormActive || hold.beastCharging);
      const f = heldBlend(tc);
      if (f !== null) {
        const h = heldScratch.current || (heldScratch.current = { eye: { x: 0, y: 0, z: 0 }, aim: new THREE.Vector3(), dir: new THREE.Vector3(),
          to: { x: 0, y: 0, z: 0 }, back: { x: 0, y: 0, z: 0 }, from: { x: 0, y: 0, z: 0 },
          flat: { x: 0, y: 0, z: 0 }, fwd: { x: 0, y: 0, z: 0 } });
        h.eye.x = translation.x; h.eye.y = translation.y + EYE_HEIGHT_M; h.eye.z = translation.z;
        h.aim.set(translation.x, translation.y + BOOM_AIM_Y, translation.z);
        camera.getWorldDirection(h.dir);
        // One ball a frame from the aim back along the boom: a wall or the ground pulls it in, clear of it every way.
        h.back.x = -h.dir.x; h.back.y = -h.dir.y; h.back.z = -h.dir.z;
        // The boom pivots where the sweep starts: the aim, or under a short form's low top, inside its capsule.
        sweepStart(h.aim, translation.y, capsuleTop, h.from);
        let room = sweepCamera(world, rapier, h.from, h.back, BOOM_DIST_M, rigidBodyRef.current, filterPredicate, unindexed);
        let along: Point = h.dir;
        // Looking down tips the boom up; under a low roof it would fold into the body, so the boom lies level instead
        // when that reaches further (the view's own aim is unchanged, only the camera's place).
        const level = Math.hypot(h.back.x, h.back.z);
        if (room !== null && h.back.y > 0 && level > 1e-3) {
          h.flat.x = h.back.x / level; h.flat.y = 0; h.flat.z = h.back.z / level;
          const flatRoom = sweepCamera(world, rapier, h.from, h.flat, BOOM_DIST_M, rigidBodyRef.current, filterPredicate, unindexed);
          if (flatRoom === null || flatRoom > room) {
            room = flatRoom;
            h.fwd.x = -h.flat.x; h.fwd.y = 0; h.fwd.z = -h.flat.z;
            along = h.fwd;
          }
        }
        heldPose(h.eye, h.from, along, f, room === null ? null : room + BOOM_WALL_GAP_M, h.to);
        // Damped by elapsed time, so the boom's ease is the same at 60 Hz and 120 Hz.
        const k = 1 - Math.exp(-HELD_DAMP_PER_S * delta);
        camera.position.x += (h.to.x - camera.position.x) * k;
        camera.position.y += (h.to.y - camera.position.y) * k;
        camera.position.z += (h.to.z - camera.position.z) * k;
      } else if (tc.active) {
        const pose = transformCamPose([translation.x, translation.y, translation.z], tc.fwd, tc.t / TRANSFORM_CAM_SEC);
        // One ball a frame from the eye (lowered into a short form's capsule) out to the reveal's place: rock behind or above stops the camera
        // BOOM_WALL_GAP_M short of it every way (game/transformCam.js revealPullIn).
        const r = revealScratch.current || (revealScratch.current = { eye: { x: 0, y: 0, z: 0 }, to: { x: 0, y: 0, z: 0 }, dir: { x: 0, y: 0, z: 0 },
          from: { x: 0, y: 0, z: 0 } });
        r.eye.x = translation.x; r.eye.y = translation.y + EYE_HEIGHT_M; r.eye.z = translation.z;
        sweepStart(r.eye, translation.y, capsuleTop, r.from);
        const ox = pose.position[0] - r.from.x, oy = pose.position[1] - r.from.y, oz = pose.position[2] - r.from.z;
        const out = Math.hypot(ox, oy, oz);
        r.dir.x = ox / out; r.dir.y = oy / out; r.dir.z = oz / out;
        const wallAt = out > 1e-3 ? sweepCamera(world, rapier, r.from, r.dir, out, rigidBodyRef.current, filterPredicate, unindexed) : null;
        revealPullIn(r.from, pose.position, wallAt, r.to);
        camera.position.x = THREE.MathUtils.lerp(camera.position.x, r.to.x, 0.85);
        camera.position.y = THREE.MathUtils.lerp(camera.position.y, r.to.y, 0.85);
        camera.position.z = THREE.MathUtils.lerp(camera.position.z, r.to.z, 0.85);
        camera.lookAt(pose.lookAt[0], pose.lookAt[1], pose.lookAt[2]);
      }
    }

    if (!tc.active) {
      // The saddle's height, as far as the roof over it lets the eye go.
      const mount = riding();
      const roof = mount ? sweepCamera(world, rapier, { x: translation.x, y: translation.y + EYE_HEIGHT_M, z: translation.z }, UP, MOUNTS[mount].eye, rigidBodyRef.current, filterPredicate, GameMethods.placedCells?.unindexed()) : null;
      camera.position.set(
        translation.x + shakeX + kick.x * motion,
        translation.y + EYE_HEIGHT_M + rideEye(delta, roof ?? undefined) + bobOffset + shakeY + kick.y * motion,
        translation.z + shakeZ + kick.z * motion,
      );
      markFollowView(true);
    }

    underRef.current = waterFace !== null && camera.position.y < waterFace;

    // Defensive camera pitch clamp to prevent gimbal lock or out-of-bounds rotation
    camera.rotation.order = 'YXZ';
    camera.rotation.y += rideTurn(ride);
    const maxPitch = Math.PI / 2 - 0.05;
    camera.rotation.x = Math.max(-maxPitch, Math.min(maxPitch, camera.rotation.x));
    // The kite's lean in a turn, eased in and out; the motion setting scales it (0 with reduced motion).
    // While a mission turns the view over (missions/tower/run.ts) the roll is its own.
    const roll = aboard && !aboard.steering ? aboard.roll * (store.juiceIntensity ?? 1) : viewRoll(store.juiceIntensity ?? 1);
    if (!camera.userData.rolling && (roll !== 0 || camera.rotation.z !== 0)) {
      camera.rotation.z += (roll - camera.rotation.z) * (1 - Math.exp(-7 * delta));
      if (roll === 0 && Math.abs(camera.rotation.z) < 1e-3) camera.rotation.z = 0;
    }

    // Force horizontal camera on first frame
    if (!cameraInitialized.current && translation.y > 0) {
      // A new player opens facing the cold brazier, which the first fight comes over (night/firstFight.js).
      camera.rotation.set(0, store.hearthLit === false ? Math.atan2(-HEARTH_BRAZIER.x, -HEARTH_BRAZIER.z) : 0, 0);
      cameraInitialized.current = true;
    }
    // Behind the hero on foot, under the kite, in the water and in the saddle; a rod is held in one's own eyes.
    steppedRef.current = true;
    fightLook.staged = tc.active;
    afootRef.current = playerFight.able && !asBeast && !aboard?.steering && !tc.active && !GameMethods.fishing?.out();

    // Sync attackStartTime at-action-time in game loop
    if (attackType !== lastAttackTypeRef.current) {
      if (attackType !== null) {
        attackStartTime.current = state.clock.elapsedTime;
      }
      lastAttackTypeRef.current = attackType;
    }
  };
  // The title films the world with this camera between two steps of the loop (render/titleView.js), and gives it back.
  useFrame((state, frameDelta) => {
    unseeFight();
    titleViewBegin(state.camera);
    shotBegin(state.camera);
    // The ship sails first, with whoever is aboard, and with her wheel in hand the view then stands back over her stern.
    const ship = isCaptureMode() ? null : GameMethods.ship;
    ship?.begin({ camera, dt: worldDelta(frameDelta), world, body: rigidBodyRef.current, ready: isWorldBuiltRef.current && spawnPosSet.current });
    steppedRef.current = false;
    stepPlayer(state, frameDelta);
    ship?.film(state.camera, realDelta(frameDelta));
    titleViewEnd(state.camera, rigidBodyRef.current?.translation(), realDelta(frameDelta));
    shotEnd(state.camera);
    // The step back is laid on last and taken off first: whoever films with this camera has put the hero's own by.
    const eye = state.camera as THREE.PerspectiveCamera, filmed = isCaptureMode() || !!lookbookPose() || titleViewOn() || !!useGameStore.getState().missionShot || !!ship?.seenFromOutside();
    eyeIs(eye);
    if (playerFight.able) {
      const body = rigidBodyRef.current, handle = body?.handle, mine: Sees = (c) => c.parent()?.handle !== handle, unindexed = GameMethods.placedCells?.unindexed();
      const deck = GameMethods.ship?.footing?.() && GameMethods.ship, face = (at: Point) => (deck ? deck.planksUnder(at) : waterAt(world, rapier, at, body ?? undefined, mine));
      if (filmed || !body) skipFight(eye);
      else seeFight(eye, afootRef.current, realDelta(frameDelta), useGameStore.getState().juiceIntensity ?? 1, {
        sweep: (from, dir, far) => sweepCamera(world, rapier, from, dir, far, body, mine, unindexed),
        ahead: (from, dir, far) => world.castRay(new rapier.Ray(from, dir), far, true, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, body)?.timeOfImpact ?? null,
        face,
      });
      // Under water is where the picture is taken, which may be over a diver's head.
      if (steppedRef.current && !filmed && fightLook.out) underRef.current = !deck && eye.position.y < (face(eye.position) ?? -Infinity);
    }
    // Whether the view drawn is under open water: the sea's look and the mix's (render/Ocean.jsx, SoundManager.jsx) go by
    // it. The title's and a film's are not, wherever the player's own eye is.
    const { submerged, missionShot, beastFormActive } = useGameStore.getState(), staged = !!missionShot || titleViewOn();
    if (submerged !== (underRef.current && !staged)) useGameStore.setState({ submerged: !submerged });
    if (handsRef.current) handsRef.current.visible = !(playerFight.ready || fightLook.out > 0.35) && !beastFormActive && !staged && !ship?.seenFromOutside();
  });

  // Hide the first-person hands and held FX during capture, so the capture frame is the world alone.
  const inCapture = useGameStore((s) => s.isCaptureMode);
  // The same for a lookbook hero pose (render/lookbookSeam.js): an elevated shot with the hands in the corner would
  // misrepresent the frame. An eye pose keeps them. Changes only when the probe poses or clears, never per frame.
  const lookbookOn = useSyncExternalStore(subscribeLookbook, lookbookHidesHands);
  // And while a beast form is worn: the view holds behind the body (W3-A B1), where hands in the corner would be no one's.
  // Changes only at a form's start and end, never per frame.
  const inForm = useGameStore((s) => s.beastFormActive);

  return (
    <group>
      <RigidBody
        ref={rigidBodyRef}
        colliders={false}
        type="kinematicPosition"
        position={PLAYER_SPAWN}
        enabledRotations={[false, false, false]}
      >
        <CapsuleCollider args={[0.5, 0.4]} />
        {/* Anchor whose PARENT is the RigidBody's own Object3D. Physics is paused during capture, so
            rapier never syncs that Object3D from the body — `setTranslation` moves the physics side only
            and the VISUAL side stays at its declared transform. `settlePlayerToGround` needs a handle on
            the visual side to move BOTH, so the captured world is deterministic. A marker child is the
            stable way to reach it: it exists from mount, unlike the beast avatar. */}
        <group ref={playerVisualAnchorRef} />
        {/* S2-B1-M7b: the visible beast (self-gates on beastFormActive -> nothing as human). At the
            player (RigidBody child); revealed by the M7a transform-cam. */}
        <PanelBoundary><Suspense fallback={null}><BeastAvatar /></Suspense></PanelBoundary>
        <PhantomBlockSystem />
        {/* SquadAISystem and ElementZoneSystem render null — pure logic, so their parent is irrelevant
            and moving them would be churn. PhantomBlockSystem must STAY: it orbits the player's origin
            and reads its own getWorldPosition, so being a body child is the whole mechanism. */}
        <SquadAISystem />
        <ElementZoneSystem />
      </RigidBody>
      {/* WORLD-SPACE effects, mounted at the scene root — NOT inside the RigidBody. 2026-08-09 audit:
          both were children of the body, which rapier drives to the player's world translation every
          step, while both assign mesh positions from world data (hurl origin from the camera, which is
          a sibling of the body; tether endpoints from ECS mob world vectors). A child of a body at world
          P given world W renders at P + W, and the player spawns at y=100. The tether hid it especially
          well: length and angle are translation-invariant, so it had the right shape in the wrong place.
          Each now asserts an untransformed parent at dev time via sceneSpace.js, so re-parenting either
          of them back under a moving node says so out loud instead of silently offsetting the render. */}
      <PanelBoundary><Suspense fallback={null}><HurlSystem /><SnareTetherSystem /></Suspense></PanelBoundary>
      {FIGHT_ON && !inCapture && <PanelBoundary><Suspense fallback={null}><FightHero body={rigidBodyRef} wallAt={wallAt} /></Suspense></PanelBoundary>}
      <TravelSlot part="air" />
      <FishingSlot part="Air" />
      <primitive object={camera} />
      {/* The hands live in the viewmodel scene, not on the camera: the composer draws them after the world with their
          own FOV and depth range, so they never sink into a wall and cast no shadow (render/viewmodel.js). */}
      <ViewmodelLayer>
        {/* A worn form hides the hands rather than unmounting them: a remount compiles their programs again at the form's
            end, a hitch of a second on a software GPU, just as the view comes back to the eye. */}
        {!inCapture && !lookbookOn && (
          <>
            <group ref={handsRef} visible={!inForm}>
              <StableMagicHands selectedBlock={selectedBlock} attackType={attackType} attackStartTime={attackStartTime} />
            </group>
            <TravelSlot part="view" />
            <FishingSlot part="View" />
          </>
        )}
      </ViewmodelLayer>
    </group>
  );
};
