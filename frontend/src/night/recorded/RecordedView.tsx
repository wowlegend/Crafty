import { useEffect, useLayoutEffect, useRef } from 'react';
import { useGameStore } from '../../store/useGameStore.tsx';
import { useT } from '../../i18n/i18n.ts';
import { keyOf } from '../../input/bindings.ts';
import { getInput } from '../../input/inputState.ts';
import { HOLD_MS } from '../../missions/shot.ts';
import { leadsWorld } from '../../net/role.ts';
import { CUTS, fetchFilm, filmCovers, filmFails, filmMissing, filmOver, filmRolls, filmWaits, keepFilm, leaveFilm, recorded, useRecorded } from './recorded.ts';

const PASSES = new Set(['Space', 'Enter', 'Escape']);

/** The recorded opening over everything, from the title on, where it waits unseen for the press on Start. */
export function Recorded() {
  const wanted = useGameStore((s) => s.hearthLit === false && !s.opened && leadsWorld());
  const is = useRecorded((s) => s.is);
  return wanted && is !== 'left' && is !== 'missing' ? <Film /> : null;
}

/** So long the last picture goes on toward the fire, ms: the world may need a while yet, and a picture that stands reads as a game that stopped. */
const ON_MS = 20_000;
/** The lines run by themselves, as the film does, and so does its way on: the page may stand still for seconds while the world gets ready, and none waits for it. */
function runLines(film: HTMLVideoElement) {
  const { to: end } = CUTS.at(-1)!, all = end * 1000 + ON_MS;
  const on = film.animate?.([{ transform: 'none' }, { offset: (end * 1000) / all, transform: 'none', easing: 'cubic-bezier(0.2, 0.5, 0.5, 1)' }, { transform: 'scale(1.16)' }], { duration: all, fill: 'both' });
  return [on, ...Array.from(film.parentElement!.querySelectorAll('span'), (line, i) => {
    const { from, to } = CUTS[i]!;
    return line.animate?.([[0, 0], [from, 0], [from + 0.6, 1], [to - 0.2, 1], [to, to === end ? 1 : 0], [end, to === end ? 1 : 0]].map(([at, opacity]) => ({ offset: at / end, opacity })), { duration: end * 1000, fill: 'both' });
  })];
}
/** They began when it did, and wait where it had to. */
function keepTime(film: HTMLVideoElement, lines: readonly (Animation | undefined)[]) {
  if (film.ended) return;
  const began = performance.now() - film.currentTime * 1000;
  for (const line of lines) if (line && Math.abs(Number(line.startTime ?? Infinity) - began) > 150) line.startTime = began;
}

function Film() {
  const t = useT();
  const seen = useRecorded(filmCovers);
  const film = useRef<HTMLVideoElement>(null), lines = useRef<ReturnType<typeof runLines>>([]);
  useEffect(() => {
    keepFilm(film.current);
    if (document.readyState === 'complete') fetchFilm(); else addEventListener('load', fetchFilm, { once: true });
    return () => { removeEventListener('load', fetchFilm); keepFilm(null); };
  }, []);
  useLayoutEffect(() => {
    if (!seen) return;
    lines.current = runLines(film.current!);
    keepTime(film.current!, lines.current);
  }, [seen]);
  useEffect(() => {
    if (!seen) return undefined;
    const from = performance.now();
    let had = false;
    // As a film the game makes ends (missions/ShotView.tsx): at a press, which is the film's alone, or as the game is paused.
    const pass = (e: Event) => { if (performance.now() - from <= HOLD_MS) return; if (e.type !== 'touchstart') e.stopImmediatePropagation(); leaveFilm(); };
    const key = (e: KeyboardEvent) => { if (!e.repeat && (PASSES.has(e.code) || keyOf(e) === 'Space')) pass(e); };
    const paused = setInterval(() => { const { active } = getInput(); if (had && !active) leaveFilm(); had = active; }, 100);
    const away = () => { if (document.visibilityState === 'hidden') film.current?.pause(); else if (recorded() === 'rolling') film.current?.play().catch(filmMissing); };
    addEventListener('mousedown', pass, true);
    addEventListener('touchstart', pass, true);
    addEventListener('keydown', key, true);
    document.addEventListener('visibilitychange', away);
    return () => {
      clearInterval(paused);
      removeEventListener('mousedown', pass, true);
      removeEventListener('touchstart', pass, true);
      removeEventListener('keydown', key, true);
      document.removeEventListener('visibilitychange', away);
    };
  }, [seen]);
  return (
    <div className="recorded" data-seen={seen || undefined} data-testid="recorded-opening" role="status">
      <video ref={film} playsInline preload="auto" disableRemotePlayback tabIndex={-1} aria-hidden onPlaying={filmRolls} onWaiting={filmWaits} onEnded={filmOver} onError={filmFails}
        onTimeUpdate={(e) => keepTime(e.currentTarget, lines.current)} />
      {seen && CUTS.map(({ line }) => <span key={line}>{t(line)}</span>)}
    </div>
  );
}
