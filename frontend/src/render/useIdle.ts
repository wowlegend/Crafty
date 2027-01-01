import { useEffect, useState } from 'react';

const TOUCHES = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'visibilitychange'] as const;

/** True once `ms` have passed with no pointer, wheel or key, while `on`; any of them makes it false again, and so does a look at the page again. */
export function useIdle(on: boolean, ms: number): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (!on) return undefined;
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), ms);
    };
    wake();
    for (const e of TOUCHES) window.addEventListener(e, wake, { passive: true, capture: true });
    return () => {
      clearTimeout(timer);
      setIdle(false);
      for (const e of TOUCHES) window.removeEventListener(e, wake, { capture: true });
    };
  }, [on, ms]);
  return idle;
}
