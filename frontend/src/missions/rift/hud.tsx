// hud.tsx — the Rift on the screen while the player is in a run: the wave, how many are left, the powers they hold, and while
// three stones stand before them, what to do; and the flash of a fall.
import React, { useEffect, useState } from 'react';
import { useT } from '../../i18n/i18n.js';
import { mayLight } from '../../game/flashes.ts';
import { missionRuns } from '../live.ts';
import { BOONS, boonWords, held } from './boons.ts';
import { Held } from './Held.tsx';
import type { RiftRun } from './run.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { RoadLine } from '../lanterns/hud.tsx';

type View = ReturnType<RiftRun['view']>;
const LOOK_MS = 150;

const run = () => missionRuns().rift as RiftRun | undefined;

/** The wave and its powers, in the compass's column (ui/hud/Way.tsx), where the next step stands outside a run. */
export function RiftLine() {
  const road = useGameStore((s) => s.missionHere === 'lanterns');
  return road ? <RoadLine /> : <WaveLine />;
}
function WaveLine() {
  const t = useT();
  const [view, setView] = useState<View>(() => run()?.view() ?? null);
  useEffect(() => {
    let was = '';
    const id = setInterval(() => {
      const v = run()?.view() ?? null, text = JSON.stringify(v && { ...v, boss: v.boss && Math.round(v.boss.health * 200) });
      if (text !== was) { was = text; setView(v); }
    }, LOOK_MS);
    return () => clearInterval(id);
  }, []);
  if (!view) return null;
  return (
    <div data-testid="rift-hud" data-wave={view.wave} data-phase={view.phase} className="halo w-full flex flex-col items-center text-center">
      <div className="mt-1 font-display text-text text-2xl leading-none">{t('rift.wave', { n: view.wave })}</div>
      <div className="mt-0.5 text-text text-base leading-tight">
        {view.offers.length ? t('rift.pick') : view.phase === 'rest' ? t('rift.wait') : t('rift.left', { n: view.left })}
      </div>
      {view.phase === 'rest' && view.prize && <div className="mt-0.5 text-sm leading-tight" style={{ color: view.prize[1] === 'mythic' ? '#7FE9FF' : '#FFC24A' }}>{t(`rift.prize.${view.prize[1]}`, { n: view.prize[0] })}</div>}
      {view.phase === 'rest' && !view.seen && <div data-testid="rift-home" className="mt-0.5 text-sm leading-tight text-text">{t('rift.home')}</div>}
      {view.seen && (
        <div data-testid="rift-seen" className="mt-1 landscape:hidden text-base leading-snug" style={{ textWrap: 'balance' }}>
          <b style={{ color: BOONS[view.seen].color }}>{t(`rift.boon.${view.seen}`)}</b> <span className="text-text">{t(...boonWords(view.seen, held(view.boons, view.seen) + 1))}</span>
        </div>
      )}
      {view.boss && <div className="mt-1.5 h-2 w-full rounded-full overflow-hidden" style={{ background: 'rgba(20,10,8,0.75)', border: '1px solid rgba(255,190,120,0.5)' }}><div className="h-full" style={{ width: `${view.boss.health * 100}%`, background: 'linear-gradient(90deg, #FF4A1E, #FFB04A)' }} /></div>}
      <div className="mt-1.5 flex flex-wrap justify-center gap-1">
        <Held boons={view.boons} />
      </div>
    </div>
  );
}

/** The world goes white with fire for a moment as the Rift or the Lantern Road takes a fall, or a second wind, once there is room for its light. */
export function RiftFlash() {
  const [flash, setFlash] = useState(0);
  useEffect(() => {
    const flashed = () => Math.max(run()?.flashAt() ?? -Infinity, missionRuns().lanterns?.flashAt?.() ?? -Infinity);
    let lit = flashed();
    const id = setInterval(() => { const at = flashed(); if (at > lit && mayLight('great')) { lit = at; setFlash(at); } }, 60);
    return () => clearInterval(id);
  }, []);
  if (!flash) return null;
  return <div key={flash} aria-hidden className="rift-flash" />;
}
