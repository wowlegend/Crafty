// ShipHud.tsx — what the ship says on screen: one line of what the talk key would do here, and, for the first few times at
// her wheel, which keys sail her. On touch the line is a button.
import { useEffect, useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import { useT } from '../i18n/i18n.js';
import { isTouchDevice } from '../input/touchDevice.js';
import { talk } from '../input/talk.js';

const TAUGHT = 'crafty_helm_taught', TIMES = 3, SHOW_MS = 16000;
const taught = () => { try { return Number(localStorage.getItem(TAUGHT)) || 0; } catch { return 0; } };

export function ShipHud() {
  const t = useT() as (key: string) => string;
  const state = useGameStore((s: { shipState?: string | null }) => s.shipState) as string | null;
  const [teach, setTeach] = useState(false);
  useEffect(() => {
    if (state !== 'wheel') { setTeach(false); return undefined; }
    const n = taught();
    if (n >= TIMES) return undefined;
    try { localStorage.setItem(TAUGHT, String(n + 1)); } catch { /* storage blocked: taught again next time */ }
    setTeach(true);
    const id = setTimeout(() => setTeach(false), SHOW_MS);
    return () => clearTimeout(id);
  }, [state]);
  if (!state) return null;
  const touch = isTouchDevice() as boolean;
  const line = t(`ship.word.${state}`);
  return (
    <div data-testid="ship-hud" data-ship-state={state} className="absolute left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2 pointer-events-none max-w-[92vw]" style={{ bottom: touch ? 72 : 150 }}>
      {teach && (
        <div className={`${touch ? 'fixed top-20 left-1/2 -translate-x-1/2 w-[46vw]' : ''} cut bg-surface/80 px-4 py-2 text-center text-text text-sm leading-relaxed`} data-testid="ship-keys">
          {t(touch ? 'ship.keys.touch' : 'ship.keys')}
        </div>
      )}
      {touch ? (
        <button data-touch-btn data-testid="ship-use" className="cut bg-surface/85 text-accent font-display text-sm tracking-wide px-4 py-2 min-h-11 pointer-events-auto" onClick={() => talk(useGameStore.getState())}>{line}</button>
      ) : (
        <div className="text-text font-display text-base tracking-wide text-center" style={{ textShadow: '0 1px 5px rgba(0,0,0,0.95), 0 0 14px rgba(0,0,0,0.6)' }}>
          <span className="text-accent">G</span>{' \u00B7 '}{line}
        </div>
      )}
    </div>
  );
}
