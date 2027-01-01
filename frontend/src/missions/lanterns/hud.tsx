// hud.tsx: the Lantern Road on the screen while the player is on it: which lantern, what its island asks, how far that is, and the powers held.
import { useEffect, useState } from 'react';
import { useT } from '../../i18n/i18n.ts';
import { LawLines } from './LawLines.tsx';
import { missionRuns } from '../live.ts';
import { BOONS, boonWords, held, pairOf } from '../rift/boons.ts';
import { lawsOf } from './laws.ts';
import { roadOn, today } from './on.ts';
import { LAST, sanitize } from './rules.ts';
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
  const { told, phase, seen: s, n } = view, share = told?.share;
  const tier = s?.relic ? tiersOf(useGameStore.getState(), s.relic) + 1 : 1;
  const seen = s && (s.relic ? relicSays(t, s.relic, tier) : [t(`rift.boon.${s.id}`), t(...boonWords(s.id, held(view.boons, s.id) + 1))]);
  const half = s && !s.relic ? pairOf(s.id, view.boons) : null, pair = half?.near ? half : null;
  return (
    <div data-testid="road-hud" data-at={view.at} data-phase={phase} data-trial={view.isle.trial} className={`road-hud halo flex flex-col items-center text-center ${view.fresh || view.offers.length ? 'road-wide' : 'w-full'}`}>
      <div className="mt-1 font-display text-text text-xl leading-none">{n > LAST ? t('lanterns.further', { n: n + 1 }) : t('lanterns.at', { n: n + 1 })}</div>
      <div className="mt-0.5 text-text text-base leading-tight" style={{ textWrap: 'balance' }}>
        {phase === 'trial' && view.turn !== null && <svg data-testid="road-turn" viewBox="0 0 24 24" width="26" height="26" className="mr-1 inline-block align-middle" style={{ transform: `rotate(${view.turn}deg)` }} aria-hidden><path d="M12 1.500L21.500 21 12 16.200 2.500 21z" fill="#FFB84A" stroke="rgba(18,12,14,0.8)" strokeWidth="1.500" /></svg>}
        {view.crate ? t('lanterns.crate') : view.offers.length ? t(view.keeps ? 'lanterns.keep' : 'lanterns.pick') : phase === 'trial' ? told && t(told.line, { n: told.n ?? 0 }) : phase === 'ways' ? t('lanterns.ways') : phase === 'home' ? t('lanterns.home') : t('lanterns.lit')}
      </div>
      {s && (
        <div data-testid="road-seen" className="mt-1 text-base leading-snug" style={{ textWrap: 'balance' }}>
          <b style={{ color: BOONS[s.id].color }}>{seen![0]}</b> <span className="text-text">{seen![1]}</span>
          {tier > 1 && <span className="block font-bold text-accent-raise">{t('lanterns.grows', { n: 'I'.repeat(tier) })}</span>}
          {pair && <span className="block font-bold" style={{ color: BOONS[pair.into].color }}>{t('lanterns.pair', { a: t(`rift.boon.${pair.with}`), b: t(`rift.boon.${pair.into}`) })}</span>}
        </div>
      )}
      {phase === 'trial' && share !== undefined && (
        <div className="mt-1.5 h-2 w-full rounded-full overflow-hidden" style={{ background: 'rgba(20,10,8,0.75)', border: '1px solid rgba(255,200,120,0.55)' }}>
          <div className="h-full" style={{ width: `${Math.round(share * 100)}%`, background: 'linear-gradient(90deg,#E89A2B,#FFE08A)' }} />
        </div>
      )}
      {/* While there is somebody to fight, nothing: by the fourteenth island three rows of signs hung over the face of whoever stood there. They are read on the way, and before a choice. */}
      {view.fresh ? <LawLines laws={view.laws} whole /> : phase !== 'trial' && <div className="mt-1 flex flex-wrap items-center justify-center gap-1"><LawLines laws={view.laws} small /><Held boons={view.boons} /></div>}
    </div>
  );
}
/** On the title, under who comes tonight: what holds up there today, for whoever has not lit all five of it. */
export function RoadAtTitle() {
  const t = useT(), heard = useGameStore((s) => sanitize(s.missions?.lanterns).heard), paid = useGameStore((s) => s.roadPaid);
  if (!roadOn || !heard || (paid?.day === today() && paid.lit > LAST)) return null;
  return <div className="title-tonight title-road" data-testid="title-road"><b>{t('lanterns.title')}</b><LawLines laws={lawsOf(today())} /></div>;
}
/** By the lantern at the gate: what holds up there, how deep it is, the time to beat, and what it gives. */
export function RoadGate() {
  const t = useT(), [gate, setGate] = useState(() => run()?.gate() ?? null), told = useGameStore((s) => !!s.missionCard); // how the last road went is read first
  useEffect(() => {
    let was = '';
    const id = setInterval(() => { const g = run()?.gate() ?? null, text = JSON.stringify(g); if (text !== was) { was = text; setGate(g); } }, 300);
    return () => clearInterval(id);
  }, []);
  if (!gate || told) return null;
  return (
    <div data-testid="road-gate" className="road-wide halo mt-1 flex flex-col items-center text-center">
      <div className="font-display text-xl leading-none text-text">{t(gate.others ? 'lanterns.gate.others' : 'lanterns.gate.today')}</div>
      <LawLines laws={gate.laws} whole />
      {gate.step > 0 && <div className="mt-1 text-base leading-tight text-accent-raise">{t('lanterns.gate.deep', { n: gate.step, k: gate.more })}</div>}
      {gate.opens && <div className="mt-1 text-base leading-tight text-accent-raise">{t(`lanterns.gate.${gate.opens}`)}</div>}
      {gate.most > 0 && !gate.opens && <div className="mt-1 text-base leading-tight text-text">{t('lanterns.gate.far', { most: gate.most })}</div>}
      {gate.best && <div className="mt-1 text-base leading-tight text-text">{t('lanterns.gate.best', { best: gate.best })}</div>}
      {(!gate.others || gate.relic) && <div className="mt-1 text-base leading-tight text-text">{t(gate.others ? `lanterns.gate.${gate.relic!}` : 'lanterns.gate.same', { h: gate.hours })}</div>}
    </div>
  );
}
