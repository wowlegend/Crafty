import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore.jsx';
import { applyMouseLook, attachPointerLook } from '../input/pointerLook.ts';
import { padPlay } from '../input/gamepad.ts';

/** The desktop's look by pointer lock, while playing. */
export function PointerLook() {
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    if (!camera) return undefined;
    const off = attachPointerLook({ camera, getSensitivity: () => useGameStore.getState().lookSensitivity });
    padPlay.look = (px, py) => applyMouseLook(camera, px, py, useGameStore.getState().lookSensitivity || 1);
    return () => { off(); padPlay.look = null; };
  }, [camera]);
  return null;
}
