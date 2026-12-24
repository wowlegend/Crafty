import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useT, type Say } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { Button, Icon } from '../ui/primitives/index.ts';
import { TitleBackdrop } from '../ui/title/TitleBackdrop.tsx';
import { asText, GONE, hardest, limitOf, slowed, spare, sure, type Scene, type SpeedResult } from './result.ts';
import type { Range } from './card.ts';
import { FRAME_MS } from './frames.ts';
import { STEPS, type Step } from './run.ts';
import './speed.css';

/** Where the test stands: waiting for its one press, getting the world ready, playing, or done. */
export type At = { is: 'asked' | 'ready' } | { is: 'playing'; step: Step } | { is: 'done'; result: SpeedResult | null; /** What ended it early, for whoever is sent a picture of the screen. */ why?: string; /** It may be asked for again here: it was not finished, or was measured before this page was opened. */ again: boolean };

const pct = (v: number) => `${Math.round(v * 100)}%`;
const stepName = (t: Say, step: Step) => (step === 'parts' ? t('speed.step.parts') : step === 'tiers' ? t('speed.step.tiers') : t(`speed.scene.${step}`));

/** What can be pressed, the first of it in hand for whoever has keys. A long page stays at its top. */
function Presses({ children }: { children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { row.current?.querySelector('button')?.focus({ preventScroll: true }); }, []);
  return <div ref={row} className="speed-press">{children}</div>;
}

export function SpeedTest({ at, ends, onStart, onStop, onLeave, onAgain }: { at: At; ends: readonly string[]; onStart: () => void; onStop: () => void; onLeave: () => void; onAgain: () => void }) {
  const t = useT();
  if (at.is === 'playing') {
    return (
      <div className="speed-over" data-testid="speed-playing">
        <div className="speed-strip" role="status">
          <span>{t('speed.now', { name: stepName(t, at.step), n: STEPS.indexOf(at.step) + 1, total: STEPS.length })}</span>
          <button type="button" className="speed-stop" onClick={onStop}>{t('speed.stop')}</button>
        </div>
      </div>
    );
  }
  if (at.is === 'done') return <Result result={at.result} ends={ends} why={at.why} again={at.again} onLeave={onLeave} onAgain={onAgain} />;
  return (
    <div className="speed-cover" role="dialog" aria-label={t('speed.title')} data-testid="speed-cover">
      <TitleBackdrop />
      <div className="speed-shade" />
      <div className="speed-ask">
        <h1>{t('speed.title')}</h1>
        <p>{t('speed.what')}</p>
        {at.is === 'asked'
          ? <><p>{t('speed.hold')}</p><Presses><Button size="lg" onClick={onStart} data-testid="speed-start">{t('speed.start')}</Button><Button size="lg" variant="ghost" onClick={onLeave}>{t('speed.leave')}</Button></Presses></>
          // Not in hand: the key that pressed Start may still be down.
          : <><p role="status" className="speed-waits">{t('speed.ready')}</p><div className="speed-press"><Button size="lg" variant="ghost" onClick={onLeave} data-testid="speed-leave">{t('speed.leave')}</Button></div></>}
      </div>
    </div>
  );
}

/** What it comes to, in a sentence. */
function verdict(t: Say, r: SpeedResult) {
  const s = hardest(r);
  if (!s) return t('speed.nothing');
  const limit = r.scenes.map((x) => limitOf(x, r)).find((l) => l === 'beat') ?? limitOf(s, r), fps = Math.round(s.fps);
  if (limit === 'beat') return t('speed.held.beat', { fps: r.beat ?? fps });
  if (limit) return t(`speed.held.${limit}`, { scene: t(`speed.scene.${s.id}`), fps });
  const left = r.scenes.map(spare);
  return left.includes(null) ? t('speed.steady.unknown', { fps }) : t('speed.steady', { fps, pct: pct(Math.min(...left as number[])) });
}
function heat(t: Say, r: SpeedResult) {
  const { walk: lost } = slowed(r); // the chips' own scores swing twofold on a device that is only busy, so they are for the text
  if (lost === null) return null;
  return lost < 0.05 ? t('speed.heat.same') : t('speed.heat.slower', { pct: pct(lost) });
}

const share = (ms: number) => Math.min(1, ms / FRAME_MS);
/** How much of a sixtieth of a second it takes, and in a paler colour how far that reached at its longest. */
function Bar({ name, ms, range, t }: { name: string; ms: number | null; range: Range | null; t: Say }) {
  return <div className="speed-bar" data-full={(ms !== null && share(ms) > 0.85) || undefined}><span>{name}</span><i>{ms !== null && <><i data-most style={{ transform: `scaleX(${share(range?.[1] ?? ms)})` }} /><i style={{ transform: `scaleX(${share(ms)})` }} /></>}</i><b>{ms === null ? t('speed.notTold') : t('speed.ms', { ms: ms.toFixed(1) })}</b></div>;
}
function SceneRow({ s, t }: { s: Scene; t: Say }) {
  const left = spare(s), [lo, hi] = s.range.fps.map(Math.round);
  return (
    <li className="speed-scene">
      <h2>{t(`speed.scene.${s.id}`)}</h2>
      <b>{t('speed.fps', { n: lo === hi ? lo : t('speed.range', { lo, hi }) })}</b>
      <small>{t('speed.slow', { ms: Math.round(s.slow) })} · {s.stutters === 0 ? t('speed.stutters.none') : s.stutters === 1 ? t('speed.stutters.one') : t('speed.stutters.many', { n: s.stutters })}{left === null ? '' : ` · ${t('speed.spare', { pct: pct(left) })}`}</small>
      <Bar name={t('speed.script')} ms={s.script} range={s.range.script} t={t} />
      <Bar name={t('speed.card')} ms={s.card} range={s.range.card} t={t} />
    </li>
  );
}

function Result({ result: r, ends, why, again, onLeave, onAgain }: { result: SpeedResult | null; ends: readonly string[]; why?: string; again: boolean; onLeave: () => void; onAgain: () => void }) {
  const t = useT();
  const [copied, setCopied] = useState<'no' | 'yes' | 'byHand'>('no');
  const text = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (copied === 'byHand') { text.current?.focus(); text.current?.select(); } }, [copied]);
  // The world under this screen is no longer looked at.
  useEffect(() => { useGameStore.setState({ frameCap: 5 }); }, []);
  if (!r?.scenes.length) {
    return (
      <div className="speed-page speed-none" role="dialog" aria-label={t('speed.title')} data-testid="speed-result">
        <p>{t('speed.nothing')}{why && <small lang="en">{why}</small>}</p>
        <Presses><Button size="lg" onClick={onAgain}>{t('speed.again')}</Button><Button size="lg" variant="secondary" onClick={onLeave}>{t('speed.leave')}</Button></Presses>
      </div>
    );
  }
  const said = asText(r, ends), most = Math.max(1, ...r.parts.map((p) => p.ms));
  const copy = () => { const failed = () => setCopied('byHand'); try { navigator.clipboard.writeText(said).then(() => setCopied('yes'), failed); } catch { failed(); } };
  return (
    <div className="speed-page scroll" role="dialog" aria-label={t('speed.title')} data-testid="speed-result">
      <header>
        <h1>{verdict(t, r)}</h1>
        <p>{[r.stoppedAt ? t('speed.stopped') : heat(t, r), r.lost.length > 0 && (r.stoppedAt?.endsWith(GONE) ? t('speed.lost.gone') : t(r.lost.length === 1 ? 'speed.lost.one' : 'speed.lost.many', { n: r.lost.length }))].filter(Boolean).join(' ')}</p>
      </header>
      <ul className="speed-scenes">{r.scenes.map((s) => <SceneRow key={s.id} s={s} t={t} />)}</ul>
      <section className="speed-parts">
        {r.parts.length > 0 && <>
          <h2>{t('speed.parts')}<small>{r.whole ? t('speed.parts.note', { lo: r.whole[0].toFixed(1), hi: r.whole[1].toFixed(1) }) : ''}</small></h2>
          <ul>{r.parts.filter((p) => p.ms >= 0.1).map((p) => <li key={p.part} data-guess={!sure(p, r.whole) || undefined}><span>{t(`speed.part.${p.part}`)}</span><i><i style={{ transform: `scaleX(${Math.max(0, p.ms) / most})` }} /></i><b>{p.ms.toFixed(1)}</b></li>)}</ul>
        </>}
        {r.tiers.length > 0 && <p className="speed-tiers">{r.tiers.map((x) => <span key={x.tier} data-now={x.tier === r.tier || undefined}>{t(`speed.tier.${x.tier}`)} <b>{x.card === null ? t('speed.tier.lost') : t('speed.ms', { ms: x.card.toFixed(1) })}</b></span>)}</p>}
        {!!r.opening?.stutters && <p className="speed-opening">{t(r.opening.stutters === 1 ? 'speed.opening.one' : 'speed.opening.many', { s: r.opening.seconds, n: r.opening.stutters, ms: r.opening.longest })}</p>}
        <p className="speed-device">{r.device.name} · {r.device.browser} · {r.api.split(' ')[0]} · {t(`speed.tier.${r.tier}`)} · {r.canvas.join(' \u00D7 ')} · {r.build}</p>
      </section>
      {copied === 'byHand' && <textarea ref={text} readOnly value={said} aria-label={t('speed.copyBy.hand')} />}
      <footer><Presses>
        <Button size="lg" onClick={copy} data-testid="speed-copy"><Icon name={copied === 'yes' ? 'check' : 'copy'} size={22} />{t(copied === 'yes' ? 'speed.copied' : 'speed.copy')}</Button>
        <Button size="lg" variant="secondary" onClick={onLeave} data-testid="speed-leave">{t('speed.leave')}</Button>
        {again && <Button size="lg" variant="ghost" onClick={onAgain}>{t('speed.again')}</Button>}
      </Presses></footer>
    </div>
  );
}
