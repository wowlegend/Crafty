// TouchSlot.jsx — the touch controls, for a device that is touched. A desktop never downloads them.
import React, { lazy, Suspense } from 'react';
import { isTouchDevice } from '../input/touchDevice.js';
import { isCaptureMode } from '../devtest/captureMode';

const load = () => import('./TouchControls');
// Asked for as this module runs, so they are here before the world they steer.
const touched = isTouchDevice() ? load() : null;
touched?.catch(() => {}); // thrown where they are drawn, to the error boundary
const TouchControls = lazy(() => touched ?? load());

export default function TouchSlot(props) {
  return isTouchDevice() || isCaptureMode() ? <Suspense fallback={null}><TouchControls {...props} /></Suspense> : null;
}
