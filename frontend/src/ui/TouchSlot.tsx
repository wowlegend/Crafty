// TouchSlot.tsx — the touch controls, for a device that is touched. A desktop never downloads them.
import React, { lazy, Suspense, type ComponentProps } from 'react';
import { isTouchDevice } from '../input/touchDevice.ts';
import { isCaptureMode } from '../devtest/captureMode.ts';

const load = () => import('./TouchControls.jsx');
// Asked for as this module runs, so they are here before the world they steer.
const touched = isTouchDevice() ? load() : null;
touched?.catch(() => {}); // thrown where they are drawn, to the error boundary
// oxlint-disable-next-line crafty/never -- without it there is no game: the page's own error screen says so
const TouchControls = lazy(() => touched ?? load());

export default function TouchSlot(props: ComponentProps<typeof TouchControls>) {
  return isTouchDevice() || isCaptureMode() ? <Suspense fallback={null}><TouchControls {...props} /></Suspense> : null;
}
