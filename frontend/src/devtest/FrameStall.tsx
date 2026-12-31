// FrameStall: DEV-only slow frames, on a hook, by which a spec sees the picture step down as on a slow device and come back.
import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { registerTestHook } from './testBridge.ts';

export function FrameStall() {
  const stallMs = useRef(0);
  useEffect(() => {
    registerTestHook('injectFrameStall', (ms: unknown) => { stallMs.current = Math.max(0, Number(ms) || 0); });
  }, []);
  useFrame(() => {
    if (!(stallMs.current > 0)) return;
    const until = performance.now() + stallMs.current;
    while (performance.now() < until) { /* busy-wait: a frame that costs stallMs */ }
  });
  return null;
}
