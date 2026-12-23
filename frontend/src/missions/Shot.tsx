// Shot.tsx: the camera of a filmed moment (shot.ts). It borrows the game's own camera for the draw alone: after every
// step of the frame, before the picture (which draws at priority 1), and gives it back straight after, so nothing that
// reads where the player looks ever sees it.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore';
import { t } from '../i18n/i18n.js';
import { worldNow } from '../game/worldClock.js';
import { cutAt, endShot, HOLD_MS, type Spot } from './shot.ts';

const own = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
const a = new THREE.Vector3(), b = new THREE.Vector3(), target = new THREE.Vector3();
const put = (v: THREE.Vector3, p: Spot) => v.set(p.x, p.y, p.z);

export function Shot() {
  const shot = useGameStore((s) => s.missionShot);
  const borrowed = useRef(false);
  useEffect(() => {
    if (!shot) return undefined;
    const root = document.documentElement;
    root.dataset.shot = '1';
    const skip = () => { if (worldNow() - shot.at > HOLD_MS) endShot(); };
    addEventListener('pointerdown', skip);
    addEventListener('keydown', skip);
    return () => {
      delete root.dataset.shot;
      delete document.body.dataset.shotTitle;
      removeEventListener('pointerdown', skip);
      removeEventListener('keydown', skip);
    };
  }, [shot]);
  // The player walked out of the mission's reach, or left for the title: the picture is theirs again.
  useEffect(() => endShot, []);
  useFrame(({ camera }) => {
    if (!shot) return;
    const now = cutAt(shot, worldNow() - shot.at);
    if (!now || !useGameStore.getState().isAlive) { endShot(); return; }
    const title = now.cut.title ? t(now.cut.title) : undefined;
    if (document.body.dataset.shotTitle !== title) {
      if (title) document.body.dataset.shotTitle = title; else delete document.body.dataset.shotTitle;
    }
    const { cut } = now, k = now.k * now.k * (3 - 2 * now.k);
    own.position.copy(camera.position);
    own.quaternion.copy(camera.quaternion);
    borrowed.current = true;
    camera.position.lerpVectors(put(a, cut.from), put(b, cut.to ?? cut.from), k);
    target.lerpVectors(put(a, cut.look), put(b, cut.lookTo ?? cut.look), k);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }, 0.5);
  useFrame(({ camera }) => {
    if (!borrowed.current) return;
    borrowed.current = false;
    camera.position.copy(own.position);
    camera.quaternion.copy(own.quaternion);
    camera.updateMatrixWorld();
  }, 2);
  return null;
}
