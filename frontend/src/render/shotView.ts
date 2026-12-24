// shotView.ts: the camera of a filmed moment (missions/shot.ts). As the title's does (titleView.ts), it borrows the player's
// for the draw and gives it back before the player's next step, so nothing the loop keeps in the camera hears of it, and
// everything that asks what is in view this frame asks about the film.
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { worldNow } from '../game/worldClock.js';
import { gameIsUp } from '../input/inputLive.js';
import { getInput } from '../input/inputState.js';
import { cutAt, endShot, type Spot } from '../missions/shot.ts';
import { lookPast } from './seeThrough.ts';

const own = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
const a = new THREE.Vector3(), b = new THREE.Vector3(), target = new THREE.Vector3();
const put = (v: THREE.Vector3, p: Spot) => v.set(p.x, p.y, p.z);
let borrowed = false, opens = 0;

export function shotBegin(camera: THREE.Camera) {
  if (!borrowed) return;
  borrowed = false;
  camera.position.copy(own.position);
  camera.quaternion.copy(own.quaternion);
  camera.updateMatrixWorld();
}

export function shotEnd(camera: THREE.Camera) {
  const s = useGameStore.getState(), shot = s.missionShot;
  if (!shot) return;
  const now = cutAt(shot, worldNow() - shot.at);
  // A pause ends it too: the world's clock has stopped, and the pause menu must be seen.
  if (!now || !gameIsUp(s, getInput().active)) { endShot(); return; }
  const { cut } = now, k = s.reducedMotion ? 1 : now.k * now.k * (3 - 2 * now.k); // each cut stands as it would have ended
  own.position.copy(camera.position);
  own.quaternion.copy(camera.quaternion);
  borrowed = true;
  opens = cut.opens ?? 0;
  camera.position.lerpVectors(put(a, cut.from), put(b, cut.to ?? cut.from), k);
  camera.lookAt(target.lerpVectors(put(a, cut.look), put(b, cut.lookTo ?? cut.look), k));
  camera.updateMatrixWorld();
}

/** The wood and the walls before what a film looks at open round it, as they do round the hero in play (seeThrough.ts). */
export function shotOpens(camera: THREE.PerspectiveCamera) {
  if (!borrowed || !opens) return;
  a.copy(camera.position).sub(target).setLength(opens).add(target);
  lookPast(camera, a.x, a.y, a.z, 1);
}
