// hud.tsx: the Lantern Road on the screen while the player is on it: which lantern, what its island asks, how far that is, and the powers held.
import { useEffect, useState } from 'react';
import { useT } from '../../i18n/i18n.ts';
import { LawLines } from './LawLines.tsx';
import { missionRuns } from '../live.ts';
import { BOONS, boonWords, held } from '../rift/boons.ts';
import { tiersOf } from '../rift/forGood.ts';
import { Held } from '../rift/Held.tsx';
import { useGameStore } from '../../store/useGameStore.tsx';
import { relicSays } from '../../arms/relicPowers.ts';
import type { RoadRun } from './run.ts';

const run = () => missionRuns().lanterns as RoadRun | undefined;
type View = ReturnType<RoadRun['view']>;

export function RoadLine() {
  const t = useT(), [view, setView] = useState<View>(() => run()?.view() ?? null);
  useEffect(() => {
    let was = '';
    const id = setInterval(() => {
      const v = run()?.view() ?? null, text = JSON.stringify(v && { ...v, told: v.told && { ...v.told, share: Math.round((v.told.share ?? 0) * 60) } });
      if (text !== was) { was = text; setView(v); }
    }, 120);
    return () => clearInterval(id);
  }, []);
  if (!view) return null;
  const { told, phase, seen: s } = view, share = told?.share;
  const seen = s && (s.relic ? relicSays(t, s.relic, tiersOf(useGameStore.getState(), s.relic) + 1) : [t(`rift.boon.${s.id}`), t(...boonWords(s.id, held(view.boons, s.id) + 1))]);
  return (
    <div data-testid="road-hud" data-at={view.at} data-phase={phase} data-trial={view.isle.trial} className="halo w-full flex flex-col items-center text-center">
      <div className="mt-1 font-display text-text text-2xl leading-none">{t('lanterns.at', { n: view.at + 1 })}</div>
      <div className="mt-0.5 text-text text-base leading-tight" style={{ textWrap: 'balance' }}>
        {view.offers.length ? t(view.keeps ? 'lanterns.keep' : 'lanterns.pick') : phase === 'trial' ? told && t(told.line, { n: told.n ?? 0 }) : phase === 'ways' ? t('lanterns.ways') : phase === 'home' ? t('lanterns.home') : t('lanterns.lit')}
      </div>
      {view.seen && (
        <div className="mt-1 landscape:hidden text-base leading-snug" style={{ textWrap: 'balance' }}>
          <b style={{ color: BOONS[view.seen.id].color }}>{seen![0]}</b> <span className="text-text">{seen![1]}</span>
        </div>
      )}
      {phase === 'trial' && share !== undefined && (
        <div className="mt-1.5 h-2 w-full rounded-full overflow-hidden" style={{ background: 'rgba(20,10,8,0.75)', border: '1px solid rgba(255,200,120,0.55)' }}>
          <div className="h-full" style={{ width: `${Math.round(share * 100)}%`, background: 'linear-gradient(90deg,#E89A2B,#FFE08A)' }} />
        </div>
      )}
      <LawLines laws={view.laws} whole={view.fresh} />
      <div className="mt-1.5 flex flex-wrap justify-center gap-1"><Held boons={view.boons} /></div>
    </div>
  );
}

/** By the lantern at the gate: what holds up there today, how deep it is, the time to beat, and when the wind brings five others. */
export function RoadGate() {
  const t = useT(), [gate, setGate] = useState(() => run()?.gate() ?? null);
  useEffect(() => {
    let was = '';
    const id = setInterval(() => { const g = run()?.gate() ?? null, text = JSON.stringify(g); if (text !== was) { was = text; setGate(g); } }, 300);
    return () => clearInterval(id);
  }, []);
  if (!gate) return null;
  return (
    <div data-testid="road-gate" className="halo mt-1 flex w-full flex-col items-center text-center">
      <div className="font-display text-xl leading-none text-text">{t('lanterns.gate.today')}</div>
      <LawLines laws={gate.laws} whole />
      {gate.step > 0 && <div className="mt-1 text-base leading-tight text-accent-raise">{t('lanterns.gate.deep', { n: gate.step, k: gate.more })}</div>}
      <div className="mt-1 text-base leading-tight text-text">{gate.best ? t('lanterns.gate.best', { best: gate.best, h: gate.hours }) : t('lanterns.gate.next', { h: gate.hours })}</div>
    </div>
  );
}
