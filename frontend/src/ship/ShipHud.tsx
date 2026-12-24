// ShipHud.tsx — what the ship says on screen: for the first few times at her wheel, which keys sail her. What the
// talk key does beside her is the HUD's own prompt (ui/hud/ActPrompt.jsx).
import { useEffect, useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import { useT } from '../i18n/i18n.js';
import { isTouchDevice } from '../input/touchDevice.js';
import { keyName, usePad } from '../input/pad.ts';

const TAUGHT = 'crafty_helm_taught', TIMES = 3, SHOW_MS = 16000;
const taught = () => { try { return Number(localStorage.getItem(TAUGHT)) || 0; } catch { return 0; } };

export function ShipHud() {
  const t = useT(), pad = usePad();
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
  if (!teach) return null;
  const keys = pad ? t('ship.keys.pad', { gust: keyName('Shift'), leap: keyName('Space'), fire: keyName('LMB') }) : t(isTouchDevice() ? 'ship.keys.touch' : 'ship.keys');
  return <div data-testid="ship-keys" role="status" className="travel-hint ship-keys halo">{keys}</div>;
}
