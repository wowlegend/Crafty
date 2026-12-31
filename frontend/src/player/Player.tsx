// Player.tsx: the player. This file mounts their body and says what their frame does, in order; each step is a file of its own beside it,
// and self.ts holds what they share. The order is the point: a step may use what the ones above it wrote, and an early return decides
// what still runs for the dead, for a world not yet built and for a body that has just been stood somewhere else.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type RootState } from '@react-three/fiber';
import { CapsuleCollider, RigidBody, useRapier } from '@react-three/rapier';
import type { PerspectiveCamera } from 'three';
import { GameMethods } from '../GameMethods.ts';
import { mobsQuery } from '../ecs/world.ts';
import { FishingSlot } from '../fishing/FishingSlot.tsx';
import { fishPose } from '../fishing/fishPose.ts';
import { fightLook } from '../fight/fightView.ts';
import { playerFight } from '../fight/playerFight.ts';
import { viewIsFree } from '../fight/viewPick.ts';
import { formLocomotion } from '../game/beasts.ts';
import { stanceFrame } from '../game/combatStance.ts';
import { MAX_SLOPE_CLIMB_RAD } from '../game/grounding.ts';
import { heavyWalkMult } from '../game/heavyAttack.ts';
import { worldTimeScale } from '../game/hitstop.ts';
import { CONTROLLER_OFFSET, placeBody } from '../game/kinematicMove.ts';
import { moveSpeed } from '../game/locomotion.ts';
import { nightPace } from '../game/sets.ts';
import { stringWalkMult } from '../game/meleeString.ts';
import { clearPlayerPoint, setPlayerPoint } from '../game/playerPoint.ts';
import { PLAYER_SPAWN } from '../game/playerSpawn.ts';
import { isWorldPaused, playNow, realDelta } from '../game/worldClock.ts';
import { isInputLive } from '../input/inputLive.ts';
import { frameIntents, getInput, resetInput } from '../input/inputState.ts';
import { rideLoco } from '../pets/ride.ts';
import { reshaped } from '../powers/form.ts';
import { markFollowView } from '../render/followView.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { TravelSlot } from '../travel/TravelSlot.tsx';
import { resetTravel } from '../travel/travel.ts';
import type { Point } from '../types/place.ts';
import { lazySlot } from '../utils/late.ts';
import { ElementZoneSystem } from '../world/ElementZoneSystem.tsx';
import { SquadAISystem } from '../world/SquadAISystem.tsx';
import { lendShoulders } from './borne.ts';
import { startDodge } from './dodge.ts';
import { drinkWalk, stepDrink } from './drink.ts';
import { posed, stepFilmed } from './film.ts';
import { AUTOSTEP, climbLedge, noteJump, stepGround, stepRise, stepWater } from './footing.ts';
import { Hands, clockHands } from './Hands.tsx';
import { installKeys } from './keys.ts';
import { mirror } from './mirror.ts';
import { lieDead, place, rise, wakesAt } from './place.ts';
import { wallAhead } from './probe.ts';
import { askRoar, feedForm, followForm, stepRoar, takeForm } from './roar.ts';
import { feeler } from '../fight/scrape.ts';
import { makeSelf, type Frame, type Self } from './self.ts';
import { stepSnare } from './snare.ts';
import { easeShove, feelHit, stepFight, stepStride, stepTrip, sweep } from './stride.ts';
import { kickView, settleSwing, stepSwing } from './swing.ts';
import { stepView } from './view.ts';

// The beast's body and the fight's come behind the first frame: a failed fetch costs the look, not the form.
const FightHero = lazySlot(() => import('../fight/FightHero.tsx'), null, 'first');
const BeastAvatar = lazySlot(() => import('../render/BeastAvatar.tsx').then((m) => ({ default: m.BeastAvatar })));

/** The player's own step. It runs on real time, so the camera and the hands never freeze with the world; the body's own time is `bodyDt`.
 *  True where it went all the way. */
function stepPlayer(p: Self, f: Frame, state: RootState, raw: number): boolean {
  f.state = state;
  f.raw = raw;
  f.dt = realDelta(raw);
  f.input = frameIntents(); // read here and nowhere else, before any early return, so that every frame spends its taps
  markFollowView(false); // only the view in the player's own eyes says so again, in stepView
  const body = p.body.current;
  if (!body || posed(p)) return false;
  f.body = body;
  // Where the player is for the systems that follow them: the body's eye, not the camera, which a form holds behind the body.
  setPlayerPoint(body.translation());
  body.wakeUp();
  f.live = isInputLive(useGameStore.getState(), getInput().active);
  f.filmed = !!useGameStore.getState().missionShot;
  f.verbNow = playNow() / 1000;

  stepRoar(p, f);
  stepSnare(p, f);
  if (!useGameStore.getState().isAlive) { lieDead(p, f); return false; }

  const s = useGameStore.getState(), { beastFormActive, activeBeastForm } = s, now = performance.now();
  f.asBeast = !!beastFormActive;
  f.mounted = rideLoco();
  f.loco = f.mounted ?? GameMethods.powers?.strides() ?? formLocomotion(beastFormActive ? activeBeastForm : null);
  stepDrink(p);
  f.walkMult = heavyWalkMult(now) * stringWalkMult(now) * drinkWalk() * (GameMethods.vigil?.walk() ?? 1) * (GameMethods.shoulders?.walk() ?? 1); // charging a heavy, or throwing a swing, slows the walk
  f.walkMult *= s.riftPowers?.pace ?? 1; // a law of the Lantern Road
  f.speed = moveSpeed(f.loco) * f.walkMult * (f.asBeast || f.mounted ? 1 : nightPace(s));
  f.at = body.translation();
  // Once a fight is joined you cannot outwalk it (game/combatStance.ts). Measured from nextTranslation: a move given on a frame that took
  // no world step is where this one starts from.
  f.stance = stanceFrame(mobsQuery.entities, body.nextTranslation(), f.dt);
  if (place(p, f)) return false;

  settleSwing(p, f);
  startDodge(p, f);
  // Read after the roll, since a perfect one starts its freeze.
  f.bodyDt = isWorldPaused() ? 0 : f.dt * worldTimeScale(performance.now(), useGameStore.getState().hitstopUntil);
  stepSwing(p, f);
  mirror(p, f);

  stepGround(p, f);
  stepWater(p, f);
  noteJump(p, f);
  climbLedge(p, f);
  stepRise(p, f);

  stepTrip(p, f);
  easeShove(p, f);
  stepStride(p, f);
  stepFight(p, f);
  feelHit(p);
  takeForm(p, f);
  sweep(p, f);

  stepView(p, f);
  fightLook.staged = p.formCam.active;
  fightLook.angling = !!GameMethods.fishing?.out() || fishPose.shows;
  // Behind the hero on foot, under the kite, in the water and in the saddle.
  p.afoot = playerFight.able && !f.asBeast && !f.aboard?.steering && !p.formCam.active;
  viewIsFree(p.afoot && !reshaped());
  clockHands(p, state.clock.elapsedTime);
  return true;
}

/** What the powers ask of the body and the hand (powers/PowersRig.tsx), and a save of the dead. Returns the way to take it back. */
function lendBody(p: Self): () => void {
  const lent = {
    loft: (speed: number) => { p.loft = speed; },
    castPose: ((move) => {
      playerFight.act(move);
      kickView(p, 'cast');
      p.hands.show?.('spell', 150);
    }) as NonNullable<typeof GameMethods.castPose>,
    carry: (to: Point) => {
      const body = p.body.current;
      if (!body) return;
      placeBody(p.world, body, to);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      p.velocityY = 0;
    },
    roar: () => askRoar(p),
    feedForm: (sec: number) => feedForm(p, sec),
    wakesAt,
  };
  Object.assign(GameMethods, lent);
  return () => { if (GameMethods.loft === lent.loft) for (const k of Object.keys(lent) as (keyof typeof lent)[]) delete GameMethods[k]; };
}

export const Player = ({ isWorldBuilt }: { isWorldBuilt: boolean }) => {
  const camera = useThree().camera as PerspectiveCamera;
  const { rapier, world } = useRapier();
  const [p] = useState(() => makeSelf(rapier, world, camera));
  const [f] = useState(() => ({}) as Frame);
  p.rapier = rapier;
  p.world = world;
  p.camera = camera;
  useEffect(() => { p.worldBuilt = isWorldBuilt; }, [p, isWorldBuilt]);

  useEffect(() => {
    if (!world) return undefined;
    const c = world.createCharacterController(CONTROLLER_OFFSET);
    c.enableAutostep(...AUTOSTEP);
    c.enableSnapToGround(0.5); // down slopes
    c.setMaxSlopeClimbAngle(MAX_SLOPE_CLIMB_RAD);
    p.controller = c;
    return () => { world.removeCharacterController(c); p.controller = null; };
  }, [p, world]);

  useEffect(() => { useGameStore.setState({ gameCamera: camera }); }, [camera]);
  useEffect(() => {
    // Rapier's own impulse does nothing to a body the game moves: a shove goes into its velocity.
    if (p.body.current) p.body.current.applyImpulse = (shove: Point) => { p.knockback.x += shove.x; p.velocityY += shove.y; p.knockback.z += shove.z; };
    useGameStore.setState({ playerRigidBodyRef: p.body });
    return () => {
      clearPlayerPoint();
      resetTravel(p.travel);
      useGameStore.setState({ playerRigidBodyRef: null, submerged: false });
    };
  }, [p]);

  const following = useRef<ReturnType<typeof followForm>>(null);
  useEffect(() => {
    const it = following.current = followForm(p);
    return () => { it.stop(); following.current = null; };
  }, [p]);
  const activeBeastForm = useGameStore((s) => s.activeBeastForm);
  useEffect(() => { following.current?.sync(); }, [activeBeastForm]);

  const isAlive = useGameStore((s) => s.isAlive), wasAlive = useRef(true);
  useEffect(() => {
    if (!isAlive && wasAlive.current) resetInput(); // what was held at the death is not held at the rise
    if (isAlive && !wasAlive.current) rise(p);
    wasAlive.current = isAlive;
  }, [p, isAlive]);

  useEffect(() => lendBody(p), [p, camera, world]);
  useEffect(lendShoulders, []);
  useEffect(() => installKeys(p), [p, camera]);

  useFrame((state, frameDelta) => stepFilmed(p, f, state, frameDelta, stepPlayer));

  const [wallAt] = useState(() => (dir: Point, reach: number) => wallAhead(p, dir, reach));
  const feel = useMemo(() => feeler(world, rapier), [world, rapier]);
  return (
    <group>
      <RigidBody ref={p.body} colliders={false} type="kinematicPosition" position={PLAYER_SPAWN} enabledRotations={[false, false, false]}>
        <CapsuleCollider args={[0.5, 0.4]} />
        {/* Its parent is the body's own Object3D, the side that is drawn. */}
        <group ref={p.anchor} />
        <BeastAvatar />
        {/* These two draw nothing. */}
        <SquadAISystem />
        <ElementZoneSystem />
      </RigidBody>
      <FightHero body={p.body} wallAt={wallAt} feel={feel} />
      <TravelSlot part="air" />
      <FishingSlot part="Air" />
      <primitive object={camera} />
      <Hands p={p} />
    </group>
  );
};
