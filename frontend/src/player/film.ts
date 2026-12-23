// film.ts: who has the camera round the player's own step. The title, a mission's film and the ship borrow it between two steps and give
// it back; the step back behind the hero (fight/fightView.ts) is laid on last and taken off first, so nothing that aims ever meets it.
import type { PerspectiveCamera } from 'three';
import type { RootState } from '@react-three/fiber';
import { GameMethods } from '../GameMethods.ts';
import { getCaptureOpts, isCaptureMode } from '../devtest/captureMode.ts';
import { fightLook, seeFight, skipFight, unseeFight } from '../fight/fightView.ts';
import { playerFight } from '../fight/playerFight.ts';
import { clearPlayerPoint } from '../game/playerPoint.ts';
import { realDelta, worldDelta } from '../game/worldClock.ts';
import { applyLookbookPose, lookbookPose } from '../render/lookbookState.ts';
import { eyeIs } from '../render/playerEye.ts';
import { shotBegin, shotEnd } from '../render/shotView.ts';
import { titleViewBegin, titleViewEnd, titleViewOn } from '../render/titleView.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Point } from '../types/place.ts';
import { sweepCamera, waterAt } from './probe.ts';
import type { Frame, Self } from './self.ts';

/**
 * The camera pinned for a picture, and the player not stepped: the visual harness's capture, and the lookbook probe's pose
 * (render/lookbookState.ts), which is null unless a script on a ?lookbook=1 page set one. The world is not paused under the lookbook, so
 * whatever follows the player reads the posed camera meanwhile.
 */
export function posed({ camera }: Self): boolean {
  if (isCaptureMode()) {
    const { position, lookAt } = getCaptureOpts().camera;
    clearPlayerPoint();
    camera.position.set(position[0], position[1], position[2]);
    camera.up.set(0, 1, 0);
    camera.lookAt(lookAt[0], lookAt[1], lookAt[2]);
    camera.fov = 75;
    camera.updateProjectionMatrix();
    return true;
  }
  const pose = lookbookPose();
  if (!pose) return false;
  clearPlayerPoint();
  applyLookbookPose(camera, pose);
  return true;
}

/** One whole frame. `step` is the player's own, and says whether it went all the way: nobody is dead, and no world is waited for. */
export function stepFilmed(p: Self, f: Frame, state: RootState, frameDelta: number, step: (p: Self, f: Frame, state: RootState, raw: number) => boolean) {
  const { world, rapier } = p, eye = state.camera as PerspectiveCamera, real = realDelta(frameDelta);
  unseeFight();
  titleViewBegin(eye);
  shotBegin(eye);
  // The ship sails first, with whoever is aboard, and with her wheel in hand the view then stands back over her stern.
  const ship = isCaptureMode() ? null : GameMethods.ship;
  ship?.begin({ camera: p.camera, dt: worldDelta(frameDelta), world, body: p.body.current, ready: p.worldBuilt && p.spawn.placed.current });
  const stepped = step(p, f, state, frameDelta);
  ship?.film(eye, real);
  titleViewEnd(eye, p.body.current?.translation(), real);
  shotEnd(eye);
  const away = isCaptureMode() || !!lookbookPose() || titleViewOn() || !!useGameStore.getState().missionShot || !!ship?.seenFromOutside();
  eyeIs(eye);
  if (playerFight.able) {
    const body = p.body.current;
    const deck = GameMethods.ship?.footing?.() && GameMethods.ship, face = (at: Point) => (deck ? deck.planksUnder(at) : waterAt(p, at));
    if (away || !body) skipFight(eye);
    else seeFight(eye, p.afoot, real, useGameStore.getState().juiceIntensity ?? 1, {
      sweep: (from, dir, far) => sweepCamera(p, from, dir, far),
      ahead: (from, dir, far) => world.castRay(new rapier.Ray(from, dir), far, true, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, body)?.timeOfImpact ?? null,
      face,
    });
    // Under water is where the picture is taken, which may be over a diver's head.
    if (stepped && !away && fightLook.out) p.under = !deck && eye.position.y < (face(eye.position) ?? -Infinity);
  }
  // Whether the view drawn is under open water: the sea's look and the mix's (render/Ocean.tsx, SoundManager.tsx) go by
  // it. The title's and a film's are not, wherever the player's own eye is.
  const { submerged, missionShot, beastFormActive } = useGameStore.getState(), staged = !!missionShot || titleViewOn();
  if (submerged !== (p.under && !staged)) useGameStore.setState({ submerged: !submerged });
  const hands = p.hands.group.current;
  if (hands) hands.visible = !(playerFight.ready || fightLook.out > 0.35) && !beastFormActive && !staged && !ship?.seenFromOutside();
}
