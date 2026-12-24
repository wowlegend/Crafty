// useWindowFocused.ts: whether the page has the focus, for canvasPace.ts. Fine pointers only: a phone or an iPad slows a page that
// is not in front by itself, and its focus events do not say whether the player is looking, so a coarse pointer always has it.
import { useEffect, useState } from 'react';

const hasFocus = () => (typeof document !== 'undefined' && typeof document.hasFocus === 'function' ? document.hasFocus() : true);

export function useWindowFocused({ finePointer }: { finePointer: boolean }) {
  const [focused, setFocused] = useState(() => (finePointer ? hasFocus() : true));
  useEffect(() => {
    if (!finePointer) return undefined;
    const onFocus = () => setFocused(true);
    const onBlur = () => setFocused(false);
    window.addEventListener('focus', onFocus);
    // oxlint-disable-next-line crafty/never -- it asks whether the window has the focus, and nothing is held
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
    };
  }, [finePointer]);
  return finePointer ? focused : true;
}
