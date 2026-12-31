import type { SyntheticEvent, TouchEvent } from 'react';
import { notePressAt } from './ownPress.ts';

/**
 * The handlers of a control that one thumb taps while the other may be on the stick: spread them on it in place of `onClick`.
 *
 * A browser makes no click of a tap while another finger is down, but the lift always comes, so a finger acts on that. The click that
 * would follow is called off, or it would press whatever the lift just put under the finger. A mouse and a key still click.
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
