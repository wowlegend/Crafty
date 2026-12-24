import type { SyntheticEvent, TouchEvent } from 'react';
import { notePressAt } from './ownPress.ts';

/**
 * The handlers of a control one thumb taps while the other may be on the stick (Pause, a hotbar slot, the gear, a tray
 * row): spread them on it in place of `onClick`.
 *
 * A browser makes no click of a tap while another finger is down, so a control that waits for one does nothing exactly
 * when a player is walking. The lift always comes, so a finger acts on it. The click that would follow is called off,
 * since it is hit-tested only after the lift's handlers ran, and would press whatever they had just put under the finger
 * (the resume overlay, a panel's first button). A mouse and a key still act through the click.
 */
export function onTap(act: (e: SyntheticEvent) => void) {
  return {
    onClick: act,
    onTouchEnd: (e: TouchEvent<HTMLElement>) => {
      const finger = e.changedTouches[0];
      if (!finger || !e.cancelable) return; // the page kept the gesture (a scroll): if it was a tap, a click comes
      const box = e.currentTarget.getBoundingClientRect();
      const on = finger.clientX >= box.left && finger.clientX <= box.right && finger.clientY >= box.top && finger.clientY <= box.bottom;
      e.preventDefault();
      if (!on) return;
      notePressAt(finger.clientX, finger.clientY);
      act(e);
    },
  };
}
