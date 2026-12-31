// hud.tsx: the Lantern Road on the screen while the player is on it: which lantern, what its island asks, how far that is, and the powers held.
import { useEffect, useState } from 'react';
import { useT } from '../../i18n/i18n.ts';
import { LawLines } from './LawLines.tsx';
import { missionRuns } from '../live.ts';
import { BOONS, BOON_IDS, boonWords, held, type BoonId, type Boons } from '../rift/boons.ts';
import { LAST } from './rules.ts';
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
  const seen = s && (s.relic ? relicSays(t, s.relic, tiersOf(useGameStore.getState(), s.relic) + 1) : [t(`rift.boon.${s.id}`), t(...boonWords(s.id, held(view.boons, s.id) + 1))]);
  const pair = s && !s.relic ? pairOf(s.id, view.boons) : null;
  return (
    <div data-testid="road-hud" data-at={view.at} data-phase={phase} data-trial={view.isle.trial} className={`halo flex flex-col items-center text-center ${view.fresh || view.offers.length ? 'road-wide' : 'w-full'}`}>
      <div className="mt-1 font-display text-text text-xl leading-none">{n > LAST ? t('lanterns.further', { n: n + 1 }) : t('lanterns.at', { n: n + 1 })}</div>
      <div className="mt-0.5 text-text text-base leading-tight" style={{ textWrap: 'balance' }}>
        {view.crate ? t('lanterns.crate') : view.offers.length ? t(view.keeps ? 'lanterns.keep' : 'lanterns.pick') : phase === 'trial' ? told && t(told.line, { n: told.n ?? 0 }) : phase === 'ways' ? t('lanterns.ways') : phase === 'home' ? t('lanterns.home') : t('lanterns.lit')}
      </div>
      {s && (
        <div data-testid="road-seen" className="mt-1 text-base leading-snug" style={{ textWrap: 'balance' }}>
          <b style={{ color: BOONS[s.id].color }}>{seen![0]}</b> <span className="text-text">{seen![1]}</span>
          {pair && <span className="block font-bold" style={{ color: BOONS[pair.into].color }}>{t('lanterns.pair', { a: t(`rift.boon.${pair.with}`), b: t(`rift.boon.${pair.into}`) })}</span>}
        </div>
      )}
      {phase === 'trial' && share !== undefined && (
        <div className="mt-1.5 h-2 w-full rounded-full overflow-hidden" style={{ background: 'rgba(20,10,8,0.75)', border: '1px solid rgba(255,200,120,0.55)' }}>
          <div className="h-full" style={{ width: `${Math.round(share * 100)}%`, background: 'linear-gradient(90deg,#E89A2B,#FFE08A)' }} />
        </div>
      )}
      {/* One row of signs while there is somebody to look at: written out they pushed a lord's name down over its body. */}
      {view.fresh ? <LawLines laws={view.laws} whole /> : <div className="mt-1 flex flex-wrap items-center justify-center gap-1"><LawLines laws={view.laws} small /><Held boons={view.boons} /></div>}
    </div>
  );
}
/** The golden power that `id` would bring nearer, with the one of its two that is held already. */
function pairOf(id: BoonId, boons: Boons): { with: BoonId; into: BoonId } | null {
  for (const into of BOON_IDS) { const { of } = BOONS[into], other = of?.find((o) => o !== id); if (other && of!.includes(id) && held(boons, other) > 0 && !held(boons, id) && !held(boons, into)) return { with: other, into }; }
  return null;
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
