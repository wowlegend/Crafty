// hud.tsx: the one number, nights held, and how near the fire is to its next step (game/vigil.ts), under the compass.
import { useEffect, useState } from 'react';
import { needOf } from '../game/vigil.ts';
import { useT } from '../i18n/i18n.ts';
import { players } from '../net/players.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { Icon } from '../ui/primitives/index.ts';
import { vigilOf } from './record.ts';

export function VigilHeld() {
  const t = useT(), v = useGameStore((s) => vigilOf(s)), [people, setPeople] = useState(1);
  useEffect(() => {
    const id = setInterval(() => setPeople(players().filter((p) => !p.agent).length || 1), 1000);
    return () => clearInterval(id);
  }, []);
  if (!v) return null;
  const need = needOf(v.step, people);
  return (
    <div className="vigil-held num halo" data-testid="vigil-held" data-held={v.held} data-step={v.step} data-fed={v.fed} role="img" aria-label={`${t('vigil.held', { n: v.held })}. ${need ? t('vigil.fire', { n: v.fed, of: need }) : ''}`}>
      <b><Icon name="fire" size={22} /><span key={v.held}>{v.held}</span></b>
      {need > 0 && <i><i style={{ width: `${Math.min(100, (v.fed / need) * 100)}%` }} /></i>}
    </div>
  );
}
