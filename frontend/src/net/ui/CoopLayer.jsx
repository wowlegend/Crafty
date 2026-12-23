// CoopLayer.jsx — the friends' part of the screen: the button that opens their panel, who is at the door, how each friend
// is doing, and the emotes. Mounted by App once the player asks for
// friends or comes by an invite (the store's withFriends), its own chunk.
import React, { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { useT } from '../../i18n/i18n.js';
import { mergeStrings } from '../../night/nightStrings.js';
import { Button } from '../../ui/primitives/index.js';
import { ON_WORLD_TEXT } from '../../ui/onWorldText.js';
import { PARTY_ROW, friendButtonsPlace, partyPlace, useHudMode } from '../../ui/hudLayout.js';
import { getInput, takeDigits } from '../../input/inputState';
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

const NEWS = { join: 'coop.news.join', left: 'coop.news.left', missed: 'coop.news.missed', wentAway: 'coop.news.wentAway', noRoom: 'coop.news.noRoom', version: 'coop.news.version' };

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
  const mode = useHudMode();
  const small = mode.short || mode.phone;
  const row = small ? PARTY_ROW.small : PARTY_ROW.full;
  return (
    <div className="pointer-events-none absolute z-30 flex flex-col" style={{ gap: row.gap, ...(mode.touch ? partyPlace(mode) : { left: 16, top: '33.333%' }) }} data-testid="coop-party">
      {friends.filter((f) => f.here).map((f) => (
        <div key={f.id} style={{ width: row.w }}>
          <div className={`flex items-center font-semibold text-text ${small ? 'gap-1 text-[11px] leading-none' : 'gap-2 text-sm'}`} style={ON_WORLD_TEXT}>
            <span className={`flex-none rotate-45 border-ink ${small ? 'h-2 w-2 border' : 'h-3 w-3 border-2'}`} style={{ background: colourHex(f.colour) }} />
            <span className="truncate">{nameText(f.name, locale)}</span>
          </div>
          <div className={`overflow-hidden rounded-sm border-ink bg-track ${small ? 'mt-0.5 h-1' : 'mt-1 h-2.5 border-2'}`}>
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
  const { touch, phone } = useHudMode();
  return (
    <div className="absolute inset-x-0 bottom-36 z-50 flex justify-center" data-testid="coop-emotes">
      <div className={`grid gap-2 rounded-lg border-chrome border-ink bg-panel p-3 ${touch && !phone ? 'grid-cols-5' : 'grid-cols-4'} ${touch ? '' : 'md:grid-cols-9'}`}>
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
        {isTouchDevice() && (
          <button type="button" data-testid="coop-point" onClick={() => onPick('point')} className="flex w-16 flex-col items-center gap-1 rounded-md bg-slot p-1.5 text-xs text-accent">
            <Icon name="eye" size={40} />
            <span className="text-center leading-tight">{t('coop.point')}</span>
          </button>
        )}
      </div>
    </div>
  );
}

/** What the bar's tiles do: a greeting, a place pointed out, or the friendly battle, begun or given up. */
function pick(k) {
  if (k === 'point') pointAhead();
  else if (k !== 'duel') emote(k);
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
  const mode = useHudMode();
  const open = useGameStore((s) => s.setShowFriends);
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

  useEffect(() => { takeDigits(picking && together); return () => takeDigits(false); }, [picking, together]);
  // Only while the player's input is the world's.
  useEffect(() => {
    if (!together) return undefined;
    const down = (e) => {
      if (e.repeat || !isInputLive(useGameStore.getState(), getInput().active)) return;
      const digit = /^Digit([1-9])$/.exec(e.code);
      if (picking && digit) { pick(EMOTE_KINDS[digit[1] - 1] ?? 'duel'); setPicking(false); }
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
  const no = knock?.refused ? t('coop.block') : t('coop.notNow');
  return (
    <>
      {/* The title and the pause panel each have their own line for it; on touch it stands in the open too. The greetings
          have no other way there. */}
      {started && touch && active && (
        <div className="fixed z-50 flex gap-2" style={friendButtonsPlace(mode)}>
          <Button variant="secondary" size="icon" data-testid="coop-button" aria-label={t('coop.title')} onClick={() => open(true)} className="h-[46px] w-[46px]">
            <Icon name="heart" size={24} />
            {friends.length > 0 && <span className="absolute -right-1 -top-1 rounded-sm bg-ink px-1 text-xs font-bold tabular-nums text-text">{friends.length + 1}</span>}
          </Button>
          {together && (
            <Button variant="secondary" size="icon" data-testid="coop-say" aria-label={t('coop.emotes')} onClick={() => setPicking((v) => !v)} className="h-[46px] w-[46px]">
              <Icon name="talk" size={24} />
            </Button>
          )}
        </div>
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
                <Button size="sm" variant="secondary" onClick={() => turnAway(knock.id)}>{!touch && '[P] '}{no}</Button>
              </div>
            </div>
          )}
          {picking && <EmoteBar onPick={(k) => { pick(k); setPicking(false); }} />}
          {own && <div className="absolute inset-x-0 bottom-40 z-30 flex justify-center"><span className="rounded-2xl border-chrome border-ink bg-text p-2"><EmoteIcon kind={own} size={48} /></span></div>}
        </>
      )}
    </>
  );
}
