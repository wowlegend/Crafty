// hud.tsx: the Lantern Road on the screen while the player is on it: which lantern, what its island asks, how far that is, and the powers held.
import { useEffect, useState } from 'react';
import { useT } from '../../i18n/i18n.ts';
import { missionRuns } from '../live.ts';
import { BOONS, boonWords, held } from '../rift/boons.ts';
import { Held } from '../rift/Held.tsx';
import type { RoadRun } from './run.ts';

const run = () => missionRuns().lanterns as RoadRun | undefined;
type View = ReturnType<RoadRun['view']>;

export function RoadLine() {
  const t = useT(), [view, setView] = useState<View>(() => run()?.view() ?? null);
  useEffect(() => {
    let was = '';
    const id = setInterval(() => {
      const v = run()?.view() ?? null, text = JSON.stringify(v && { ...v, boss: v.boss !== null && Math.round(v.boss * 200), told: v.told && { ...v.told, share: Math.round((v.told.share ?? 0) * 60) } });
      if (text !== was) { was = text; setView(v); }
    }, 120);
    return () => clearInterval(id);
  }, []);
  if (!view) return null;
  const { told, phase } = view, share = view.boss ?? told?.share;
  return (
    <div data-testid="road-hud" data-at={view.at} data-phase={phase} data-trial={view.isle.trial} className="halo w-full flex flex-col items-center text-center">
      <div className="mt-1 font-display text-text text-2xl leading-none">{t('lanterns.at', { n: view.at + 1 })}</div>
      <div className="mt-0.5 text-text text-base leading-tight" style={{ textWrap: 'balance' }}>
        {view.offers.length ? t(view.keeps ? 'lanterns.keep' : 'lanterns.pick') : phase === 'trial' ? told && t(told.line, { n: told.n ?? 0 }) : phase === 'ways' ? t('lanterns.ways') : phase === 'home' ? t('lanterns.home') : t('lanterns.lit')}
      </div>
      {view.seen && (
        <div className="mt-1 landscape:hidden text-base leading-snug" style={{ textWrap: 'balance' }}>
          <b style={{ color: BOONS[view.seen].color }}>{t(`rift.boon.${view.seen}`)}</b> <span className="text-text">{t(...boonWords(view.seen, held(view.boons, view.seen) + 1))}</span>
        </div>
      )}
      {phase === 'trial' && share !== undefined && share !== null && (
        <div className="mt-1.5 h-2 w-full rounded-full overflow-hidden" style={{ background: 'rgba(20,10,8,0.75)', border: '1px solid rgba(255,200,120,0.55)' }}>
          <div className="h-full" style={{ width: `${Math.round(share * 100)}%`, background: view.boss !== null ? 'linear-gradient(90deg,#B5311C,#FF8A3C)' : 'linear-gradient(90deg,#E89A2B,#FFE08A)' }} />
        </div>
      )}
      <div className="mt-1.5 flex flex-wrap justify-center gap-1"><Held boons={view.boons} /></div>
    </div>
  );
}
