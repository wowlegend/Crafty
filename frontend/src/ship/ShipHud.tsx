// ShipHud.tsx — what the ship says on screen: for the first few times at her wheel, which keys sail her, and at her gun how it is fired. What the
// talk key does beside her is the HUD's own prompt (ui/hud/ActPrompt.tsx).
import { useEffect, useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import { useT } from '../i18n/i18n.js';
import { isTouchDevice } from '../input/touchDevice.js';
import { keyName, usePad } from '../input/pad.ts';

const TAUGHT = { wheel: 'crafty_helm_taught', gun: 'crafty_gun_taught', sky: 'crafty_sky_taught' }, TIMES = 3, SHOW_MS = { wheel: 16000, gun: 9000, sky: 14000 };
const SAYS = { wheel: ['ship.keys', 'ship.keys.pad', 'ship.keys.touch'], gun: ['ship.gun', 'ship.gun.pad', 'ship.gun.touch'], sky: ['ship.sky', 'ship.sky.pad', 'ship.sky.touch'] } as const;
const taught = (at: keyof typeof TAUGHT) => { try { return Number(localStorage.getItem(TAUGHT[at])) || 0; } catch { return 0; } };

export function ShipHud() {
  const t = useT(), pad = usePad();
  const state = useGameStore((s: { shipState?: string | null }) => s.shipState) as string | null;
  const raid = useGameStore((s) => s.raid !== null);
  const [teach, setTeach] = useState<keyof typeof TAUGHT | null>(null);
  useEffect(() => {
    if (state !== 'wheel' && state !== 'gun') { setTeach(null); return undefined; }
    // With the sail for it, how she goes up is the news.
    const what = state === 'wheel' && useGameStore.getState().travelGear.skysail && taught('sky') < TIMES ? 'sky' : state, n = taught(what);
    if (n >= TIMES) return undefined;
    try { localStorage.setItem(TAUGHT[what], String(n + 1)); } catch { /* storage blocked: taught again next time */ }
    setTeach(what);
    const id = setTimeout(() => setTeach(null), SHOW_MS[what]);
    return () => clearTimeout(id);
  }, [state]);
  if (!teach || raid) return null; // a captain's own line says what to do about her
  const keys = t(SAYS[teach][pad ? 1 : isTouchDevice() ? 2 : 0], { gust: keyName('Shift'), leap: keyName('Space'), fire: keyName('LMB') });
  return <div data-testid="ship-keys" role="status" className="travel-hint ship-keys halo">{keys}</div>;
}
