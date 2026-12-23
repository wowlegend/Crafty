// hud.tsx — the Rift on the screen while the player is in a run: the wave, how many are left, the powers they hold, and while
// three stones stand before them, what to do. Mounted with the missions' card (missions/hud.jsx).
import React, { useEffect, useState } from 'react';
import { useT } from '../../i18n/i18n.js';
import { missionRuns } from '../live.js';
import { BOONS, BOON_IDS, held } from './boons.ts';
import { shapesOf } from './icons.ts';
import type { RiftRun } from './run.ts';

type View = ReturnType<RiftRun['view']>;
const LOOK_MS = 150, FLASH_MS = 900;

export function RiftHud() {
  const t = useT();
  const [view, setView] = useState<View>(null), [flash, setFlash] = useState(0);
  useEffect(() => {
    let was = 'null', lit = (missionRuns().rift as RiftRun | undefined)?.flashAt() ?? -Infinity;
    const id = setInterval(() => {
      const run = missionRuns().rift as RiftRun | undefined, v = run?.view() ?? null, text = JSON.stringify(v && { ...v, offers: v.offers.length, boss: v.boss && Math.round(v.boss.health * 200) });
      if (text !== was) { was = text; setView(v); }
      const at = run?.flashAt() ?? -Infinity;
      if (at > lit) { lit = at; setFlash(at); }
    }, LOOK_MS);
    return () => clearInterval(id);
  }, []);
  const shade = '0 1px 5px rgba(0,0,0,0.95), 0 0 14px rgba(0,0,0,0.6)';
  return (
    <>
      {flash > 0 && <div key={flash} aria-hidden className="absolute inset-0 z-20 pointer-events-none" style={{ background: 'radial-gradient(circle, rgba(255,226,170,0.95), rgba(255,106,30,0.85))', animation: `rift-flash ${FLASH_MS}ms ease-out forwards` }} />}
      <style>{'@keyframes rift-flash { from { opacity: 1 } to { opacity: 0 } }'}</style>
      {view && (
        <div data-testid="rift-hud" data-wave={view.wave} data-phase={view.phase} className="absolute left-1/2 -translate-x-1/2 z-20 pointer-events-none flex flex-col items-center text-center" style={{ top: 62, textShadow: shade, width: 'min(92vw, 460px)' }}>
          <div key={view.wave} className="font-display text-text text-3xl leading-none">{t('rift.wave', { n: view.wave })}</div>
          <div className="mt-1 text-text text-sm leading-tight">
            {view.offers.length ? t('rift.pick') : view.phase === 'rest' ? t('rift.wait') : t('rift.left', { n: view.left })}
          </div>
          {view.boss && <div className="mt-1.5 h-2 w-full max-w-[340px] rounded-full overflow-hidden" style={{ background: 'rgba(20,10,8,0.75)', border: '1px solid rgba(255,190,120,0.5)' }}><div className="h-full" style={{ width: `${view.boss.health * 100}%`, background: 'linear-gradient(90deg, #FF4A1E, #FFB04A)' }} /></div>}
          <div className="mt-2 flex flex-wrap justify-center gap-1.5">
            {BOON_IDS.filter((id) => held(view.boons, id)).map((id) => (
              <span key={id} data-boon={id} className="relative flex items-center rounded-md px-1 py-0.5" style={{ background: 'rgba(18,12,14,0.72)', border: `1px solid ${BOONS[id].color}` }}>
                {shapesOf(id).map((d) => <svg key={d} viewBox="0 0 24 24" width="17" height="17"><path d={d} fill={BOONS[id].color} fillRule="evenodd" /></svg>)}
                {held(view.boons, id) > 1 && <span className="ml-0.5 text-text text-xs font-bold leading-none">{held(view.boons, id)}</span>}
              </span>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
