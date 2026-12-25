import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore.jsx';
import { applyMouseLook, attachPointerLook } from '../input/pointerLook.ts';
import { padPlay } from '../input/gamepad.ts';

/** The look by pointer lock and by a controller's stick, while playing, each by the settings as they are now. */
export function PointerLook() {
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    if (!camera) return undefined;
    const off = attachPointerLook((dx, dy) => { const s = useGameStore.getState(); applyMouseLook(camera, dx, dy, s.lookSensitivity, s.invertMouse); });
    padPlay.look = (px, py) => { const s = useGameStore.getState(); applyMouseLook(camera, px, py, s.lookSensitivity, s.invertPad); };
    return () => { off(); padPlay.look = null; };
  }, [camera]);
  return null;
}
