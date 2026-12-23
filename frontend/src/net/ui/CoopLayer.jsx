// CoopLayer.jsx — the friends' part of the screen: the button that opens their panel, who is at the door, how each friend
// is doing, and the emotes. Mounted by App behind `?coop` (net/coopFlag.js), its own chunk.
import React, { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { useT } from '../../i18n/i18n.js';
import { mergeStrings } from '../../night/nightStrings.js';
import { Button } from '../../ui/primitives/index.js';
import { ON_WORLD_TEXT } from '../../ui/onWorldText.js';
import { getInput } from '../../input/inputState';
import { isInputLive } from '../../input/inputLive.js';
import { useActiveInput } from '../../input/useActiveInput';
import { isTouchDevice } from '../../input/touchDevice';
import { GameMethods } from '../../GameMethods';
import { useGameSounds } from '../../SoundManager';
import { colourHex, nameText } from '../names.js';
import { arrive, currentPlay, emote, goHome, letIn, ping, turnAway, useCoop } from '../session.js';
import { EMOTES, EMOTE_KINDS } from './emotes.js';
import { COOP_STRINGS } from './coopStrings.js';
import { DuelHud, answerDuel, askForDuel, askedToDuel } from './DuelHud.jsx';
import { Icon } from '../../ui/primitives/Icon.jsx';
import { act } from '../role.js';
import { me } from '../players.js';

mergeStrings(COOP_STRINGS);

const NEWS = { join: 'coop.news.join', left: 'coop.news.left', missed: 'coop.news.missed' };

const EmoteIcon = ({ kind, size = 40 }) => (
  <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden>
    {EMOTES[kind].icon.map(({ d, c, w }, i) => (w
      ? <path key={i} d={d} fill="none" stroke={c} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
      : <path key={i} d={d} fill={c} />))}
  </svg>
);

/** What the player looks at, up to 120 m off, for the others to see. */
function pointAhead() {
  const cam = useGameStore.getState().gameCamera;
  if (!cam || !GameMethods.castWorldRay) return;
  const e = cam.matrixWorld.elements;
  const dir = { x: -e[8], y: -e[9], z: -e[10] };
  const hit = GameMethods.castWorldRay(cam.position, dir, 120);
  const d = hit?.toi ?? 40;
  ping([cam.position.x + dir.x * d, cam.position.y + dir.y * d, cam.position.z + dir.z * d]);
}

/** Each friend's health, read four times a second off the session's records. */
function Party() {
  const { friends, version } = useCoop();
  const locale = useGameStore((s) => s.locale);
  const bars = useRef(new Map());
  useEffect(() => {
    const timer = setInterval(() => {
      for (const f of currentPlay()?.friends ?? []) {
        const el = bars.current.get(f.id);
        if (el) { el.style.width = `${Math.round((f.alive ? f.health : 0) * 100)}%`; el.parentElement.parentElement.style.opacity = f.away ? 0.5 : 1; }
      }
    }, 250);
    return () => clearInterval(timer);
  }, [version]);
  return (
    <div className="pointer-events-none absolute left-4 top-1/3 z-30 flex flex-col gap-3" data-testid="coop-party">
      {friends.filter((f) => f.here).map((f) => (
        <div key={f.id} className="w-36">
          <div className="flex items-center gap-2 text-sm font-semibold text-text" style={ON_WORLD_TEXT}>
            <span className="h-3 w-3 flex-none rotate-45 border-2 border-ink" style={{ background: colourHex(f.colour) }} />
            <span className="truncate">{nameText(f.name, locale)}</span>
          </div>
          <div className="mt-1 h-2.5 overflow-hidden rounded-sm border-2 border-ink bg-track">
            <div ref={(el) => { if (el) bars.current.set(f.id, el); else bars.current.delete(f.id); }} className="h-full" style={{ width: '100%', background: colourHex(f.colour) }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function EmoteBar({ onPick }) {
  const t = useT();
  const fighting = useGameStore((s) => s.sparring);
  return (
    <div className="absolute inset-x-0 bottom-36 z-40 flex justify-center" data-testid="coop-emotes">
      <div className="grid grid-cols-4 gap-2 rounded-lg border-chrome border-ink bg-panel p-3 md:grid-cols-9">
        {EMOTE_KINDS.map((k, i) => (
          <button key={k} type="button" onClick={() => onPick(k)} className="flex w-16 flex-col items-center gap-1 rounded-md bg-slot p-1.5 text-xs text-text">
            <EmoteIcon kind={k} />
            <span>{t(`coop.emote.${k}`)}</span>
            {!isTouchDevice() && <span className="font-display text-text-muted">{i + 1}</span>}
          </button>
        ))}
        <button type="button" data-testid="duel-start" onClick={() => onPick('duel')} className="flex w-16 flex-col items-center gap-1 rounded-md bg-slot p-1.5 text-xs text-accent">
          <Icon name="sword" size={40} />
          <span className="text-center leading-tight">{fighting ? t('coop.duel.quit') : t('coop.duel')}</span>
          {!isTouchDevice() && <span className="font-display text-text-muted">9</span>}
        </button>
      </div>
    </div>
  );
}

/** What the bar's tiles do: a greeting, or the friendly battle, begun or given up. */
function pick(k) {
  if (k !== 'duel') emote(k);
  else if (useGameStore.getState().sparring) act('duel.quit', null, me());
  else askForDuel();
}

export function CoopLayer() {
  const t = useT();
  const { role, status, problem, requests, friends, news } = useCoop();
  const locale = useGameStore((s) => s.locale);
  const started = useGameStore((s) => s.gameStarted);
  const built = useGameStore((s) => s.isSpawnChunkLoaded);
  const active = useActiveInput();
  const open = useGameStore((s) => s.setShowFriends);
  const paused = useGameStore((s) => s.showSettings);
  const [picking, setPicking] = useState(false);
  const [own, setOwn] = useState(null);
  const knock = requests[0] ?? null;
  const together = role !== 'solo' && status !== 'ended';
  const { playUIOpen } = useGameSounds();

  useEffect(() => { if (started && built) arrive(); }, [started, built, status]);
  useEffect(() => { if (status === 'ended') { setPicking(false); } }, [status]);

  useEffect(() => {
    if (!news) return undefined;
    const vars = { name: nameText(news.name, useGameStore.getState().locale) };
    const line = NEWS[news.kind];
    if (line) useGameStore.getState().addNotification?.(line, 'info', { vars, each: true });
    if (news.kind === 'join' || news.kind === 'knock') playUIOpen();
    if (news.kind !== 'self') return undefined;
    setOwn(news.emote);
    const timer = setTimeout(() => setOwn(null), 1800);
    return () => clearTimeout(timer);
  }, [news]);

  // Before the game's own keys (its digits pick a spell), and only while the player's input is the world's.
  useEffect(() => {
    if (!together) return undefined;
    const down = (e) => {
      if (e.repeat || !isInputLive(useGameStore.getState(), getInput().active)) return;
      const digit = /^Digit([1-9])$/.exec(e.code);
      if (picking && digit) { pick(EMOTE_KINDS[digit[1] - 1] ?? 'duel'); setPicking(false); e.stopImmediatePropagation(); }
      else if (e.code === 'KeyY') setPicking((v) => !v);
      else if (e.code === 'KeyN') pointAhead();
      else if (knock && e.code === 'KeyO') letIn(knock.id);
      else if (knock && e.code === 'KeyP') turnAway(knock.id);
      else if ((e.code === 'KeyO' || e.code === 'KeyP') && askedToDuel(useGameStore.getState().duel)) answerDuel(e.code === 'KeyO');
    };
    window.addEventListener('keydown', down, true);
    return () => window.removeEventListener('keydown', down, true);
  }, [together, picking, knock]);

  if (status === 'ended') {
    return (
      <div role="alertdialog" aria-modal="true" data-testid="coop-ended" className="fixed inset-0 flex flex-col items-center justify-center gap-5 bg-ink/90 p-6 text-center" style={{ zIndex: 10002 }}>
        <h2 className="font-display text-3xl text-text">{t('coop.ended')}</h2>
        <p className="max-w-sm text-lg text-text">{t(`coop.why.${problem}`)} {t('coop.ended.body')}</p>
        <Button size="lg" onClick={goHome} data-testid="coop-home">{t('coop.leave')}</Button>
      </div>
    );
  }
  const touch = isTouchDevice();
  return (
    <>
      {/* The title has its own line for it; in play it stands by the pause panel, and on touch in the open. */}
      {started && (paused || (touch && active)) && (
        <Button variant="secondary" size={touch && active ? 'sm' : 'md'} data-testid="coop-button" onClick={() => { useGameStore.getState().setShowSettings(false); open(true); }}
          className={`fixed z-50 ${touch && active ? 'left-4 top-1/4' : 'bottom-6 left-6'}`}>
          {t('coop.title')}{friends.length > 0 && ` (${friends.length + 1})`}
        </Button>
      )}
      {together && active && (
        <>
          <Party />
          <DuelHud />
          {knock && (
            <div className="absolute inset-x-0 top-24 z-40 flex justify-center" data-testid="coop-knock">
              <div className="flex items-center gap-3 rounded-lg border-chrome border-accent bg-panel px-4 py-2 text-text">
                <span className="h-4 w-4 rotate-45 border-2 border-ink" style={{ background: colourHex(knock.colour) }} />
                <span className="font-semibold">{t('coop.wants', { name: nameText(knock.name, locale) })}</span>
                <Button size="sm" onClick={() => letIn(knock.id)}>{!touch && '[O] '}{t('coop.letIn')}</Button>
                <Button size="sm" variant="secondary" onClick={() => turnAway(knock.id)}>{!touch && '[P] '}{t('coop.notNow')}</Button>
              </div>
            </div>
          )}
          {picking && <EmoteBar onPick={(k) => { pick(k); setPicking(false); }} />}
          {own && <div className="absolute inset-x-0 bottom-40 z-30 flex justify-center"><span className="rounded-2xl border-chrome border-ink bg-text p-2"><EmoteIcon kind={own} size={48} /></span></div>}
          {touch && <Button size="sm" variant="secondary" className="absolute left-4 top-[calc(25%+3rem)] z-40" onClick={() => setPicking((v) => !v)}>{t('coop.emotes')}</Button>}
        </>
      )}
    </>
  );
}
