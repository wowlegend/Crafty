// CoopLayer.jsx — the friends' part of the screen: who is at the door, how each friend is doing, and what they say
// (theme/friends.css). Mounted by App once the player asks for friends or comes by an invite (the store's withFriends), its
// own chunk.
import React, { useEffect, useRef, useState } from 'react';
import { Vector3 } from 'three';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT } from '../../i18n/i18n.ts';
import { mergeStrings } from '../../night/nightStrings.js';
import { Button, Icon, Key } from '../../ui/primitives/index.ts';
import '../../theme/fightPad.css'; // the round button's look
import { Standstill } from '../../ui/Standstill.tsx';
import { useHudMode } from '../../ui/hudLayout.ts';
import { keyOf, takeDigits } from '../../input/bindings.ts';
import { digitsTaken, getInput } from '../../input/inputState.ts';
import { isInputLive } from '../../input/inputLive.ts';
import { useActiveInput } from '../../input/useActiveInput.ts';
import { padPlay } from '../../input/gamepad.ts';
import { usePad } from '../../input/pad.ts';
import { GameMethods } from '../../GameMethods.ts';
import { useGameSounds } from '../../audio/SoundManager.jsx';
import { colourHex, COLOURS, nameText, whoText } from '../names.ts';
import { company } from '../company.ts';
import { arrive, comeBack, currentPlay, emote, goHome, knockAgain, letIn, ping, toHearth, turnAway, useCoop, type NewsKind } from '../session.ts';
import { EMOTES, EMOTE_KINDS, type EmoteKind } from './emotes.ts';
import { COOP_STRINGS, type CoopLine } from './coopStrings.ts';
import { sayWhy } from './whyLine.ts';
import { DuelHud, answerDuel, askForDuel, askedToDuel } from './DuelHud.tsx';
import { Asks } from './Asks.tsx';
import { Gem } from './CardPicker.tsx';
import { act, worldHears } from '../role.ts';
import { hushShutIn, useShutIn } from '../shutIn.ts';
import { me } from '../players.ts';
import type { Friend } from '../play.ts';
import type { PlayerId } from '../messages.ts';
import { lent } from '../../travel/gear.ts';
import { useBand } from '../../game/danceBand.ts';
import { playerFight } from '../../fight/playerFight.ts';
import { fightLook } from '../../fight/fightView.ts';
import { DANCE_STRINGS } from '../../dance/danceStrings.ts';
import '../../theme/emotes.css';
import { gazeOf } from '../../render/playerEye.ts';
import { MENDING_AT } from '../../ui/touch/fightPad.ts';

mergeStrings(COOP_STRINGS); mergeStrings(DANCE_STRINGS);

const NEWS: Partial<Record<NewsKind, CoopLine>> = { join: 'coop.news.join', left: 'coop.news.left', page: 'coop.news.page', lost: 'coop.news.lost', spent: 'coop.news.spent', missed: 'coop.news.missed', wentAway: 'coop.news.wentAway', noRoom: 'coop.news.noRoom', shut: 'coop.news.shut', version: 'coop.news.version' };

/** Who has come, large, for a while: whoever plays is looking elsewhere, and two friends didn't know each other's names here (playtest, 1 Jan 2027). */
const CAME_MS = 6500;
interface Came { title: string; colour: number; id: number; /** What this player is called there: a host who was called by his name did not know that it was his. */ me?: string }
function CameIn({ came, keys }: { came: Came; keys: boolean }) {
  const t = useT();
  return (
    <div key={came.id} className="came halo" role="status" data-testid="coop-came">
      <div className="came-who"><Gem colour={came.colour} /><b>{came.title}</b></div>
      {came.me && <small>{t('coop.came.me', { me: came.me })}</small>}
      <small>{t(keys ? 'coop.came.keys' : 'coop.came.touch')}</small>
    </div>
  );
}

const isEmote = (k: string | null): k is EmoteKind => k !== null && Object.hasOwn(EMOTES, k);
const EmoteIcon = ({ kind, size = 40 }: { kind: EmoteKind; size?: number }) => (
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
  const dir = gazeOf(cam, new Vector3());
  const hit = GameMethods.castWorldRay(cam.position, dir, 120);
  const d = hit?.toi ?? 40;
  ping([cam.position.x + dir.x * d, cam.position.y + dir.y * d, cam.position.z + dir.z * d]);
}

/** Among strangers, how many are shown and from how near, metres; and how much nearer another has to be to take the place of one who is. */
const SHOWN = 3, BESIDE_M = 60, KEEPS_M = 6;
/** Who is beside this player: the nearest few, by their ids. */
function beside(was: readonly PlayerId[]): PlayerId[] {
  const at = me(), far = (f: Friend) => Math.hypot(f.x - at.x, f.z - at.z) - (was.includes(f.id) ? KEEPS_M : 0), { hidden } = useCoop.getState();
  return (currentPlay()?.friends ?? []).filter((f) => f.seen && !hidden.has(f.id) && far(f) < BESIDE_M).sort((a, b) => far(a) - far(b)).slice(0, SHOWN).map((f) => f.id).sort((a, b) => a - b);
}

/** Each friend's health, read four times a second off the session's records. Of a world of strangers the nearest few, and how many more there are. */
function Party({ keys }: { keys: boolean }) {
  const t = useT();
  const { friends, hidden, version, open } = useCoop();
  const [near, setNear] = useState<readonly PlayerId[]>([]);
  const locale = useGameStore((s) => s.locale);
  const bars = useRef(new Map());
  useEffect(() => {
    const timer = setInterval(() => {
      if (open) setNear((was) => { const now = beside(was); return String(now) === String(was) ? was : now; });
      for (const f of currentPlay()?.friends ?? []) {
        const el = bars.current.get(f.id);
        if (el) { el.style.width = `${Math.round((f.alive ? f.health : 0) * 100)}%`; el.parentElement.parentElement.style.opacity = f.away ? 0.5 : 1; }
      }
    }, 250);
    return () => clearInterval(timer);
  }, [version, open]);
  const all = friends.filter((f) => f.here && !hidden.has(f.id)), shown = open ? all.filter((f) => near.includes(f.id)) : all, more = all.length - shown.length;
  return (
    <div className="party halo" data-testid="coop-party">
      {shown.map((f) => (
        <div key={f.id} className="mate" style={{ '--who': colourHex(f.colour) }}>
          <div className="mate-name"><Gem colour={f.colour} /><span>{whoText(f, locale)}</span></div>
          <div className="mate-line"><div ref={(el) => { if (el) bars.current.set(f.id, el); else bars.current.delete(f.id); }} style={{ width: '100%' }} /></div>
        </div>
      ))}
      {more > 0 && <div className="mates-more" data-testid="coop-more" aria-label={t('coop.world.more', { n: more })}>{keys ? t('coop.world.more', { n: more }) : `+${more}`}</div>}
    </div>
  );
}

/** While somebody's line is broken: they stand still here, or for a guest everybody does. */
function Mending() {
  const t = useT(), mode = useHudMode();
  const { friends, mending } = useCoop();
  const locale = useGameStore((s) => s.locale);
  const names = friends.filter((f) => mending.includes(f.id)).map((f) => nameText(f.name, locale));
  return names.length ? <div role="status" data-testid="coop-mending" className="travel-hint halo" style={MENDING_AT[mode]}>{t('coop.mending', { name: names.join(t('notice.listSep')) })}</div> : null;
}

function EmoteBar({ keys, onPick }: { keys: boolean; onPick: (k: Pick) => void }) {
  const t = useT();
  const fighting = useGameStore((s) => s.sparring);
  const pad = usePad(), bar = useRef<HTMLDivElement>(null);
  useEffect(() => { if (pad) bar.current?.querySelector('button')?.focus(); }, [pad]);
  return (
    <div ref={bar} className="emotes" data-testid="coop-emotes">
      {EMOTE_KINDS.map((k, i) => (
        <button key={k} type="button" onClick={() => onPick(k)} className="emote cut">
          {keys && !pad && <Key>{i + 1}</Key>}<EmoteIcon kind={k} size={44} />{t(`coop.emote.${k}`)}
        </button>
      ))}
      {worldHears('duel') && <button type="button" data-testid="duel-start" onClick={() => onPick('duel')} className="emote emote-duel cut">
        {keys && !pad && <Key>9</Key>}<Icon name="sword" size={44} />{t(fighting ? 'coop.duel.quit' : 'coop.duel')}
      </button>}
      {!keys && <button type="button" data-testid="coop-point" onClick={() => onPick('point')} className="emote cut"><Icon name="eye" size={44} />{t('coop.point')}</button>}
      <button type="button" data-testid="to-dances" onClick={() => onPick('dance')} className="emote cut">{keys && !pad && <Key>Y</Key>}<Icon name="music" size={44} />{t('dance.dance')}</button>
    </div>
  );
}

/** The way out of a house that another built round this player (net/shutIn.ts), taken or not. */
function leaveHouse(yes: boolean) { hushShutIn(); if (yes) toHearth(); }

type Pick = EmoteKind | 'duel' | 'point' | 'dance';
/** What the bar's tiles do: a greeting, a place pointed out, or the friendly battle, begun or given up. */
function pick(k: Pick) {
  if (k === 'point') pointAhead();
  else if (k !== 'duel') {
    emote(k);
    if (fightLook.out > 0.5 && !playerFight.doing) playerFight.act(`say.${k}`); // and their own body does what the friends see
  }
  else if (useGameStore.getState().sparring) act('duel.quit', null, me());
  else askForDuel();
}

export function CoopLayer() {
  const t = useT();
  const { role, status, problem, requests, news, open } = useCoop();
  const locale = useGameStore((s) => s.locale);
  const started = useGameStore((s) => s.gameStarted);
  const built = useGameStore((s) => s.isSpawnChunkLoaded && s.worldDrawn);
  const active = useActiveInput();
  const mode = useHudMode();
  const [picking, setPicking] = useState(false);
  const [own, setOwn] = useState<EmoteKind | null>(null);
  const [came, setCame] = useState<Came | null>(null);
  // Of one who came while the title or a page was up, it is said once the world is seen.
  useEffect(() => { if (!came || !started || !active) return undefined; const id = setTimeout(() => setCame(null), CAME_MS); return () => clearTimeout(id); }, [came, started, active]);
  const askedNow = useGameStore((s) => askedToDuel(s.duel)), shutIn = useShutIn((s) => s.asks);
  // One question at a time, since both are answered by the same two keys: the battle's first, which nobody waits long for.
  const knock = askedNow ? null : requests[0] ?? null;
  const together = role !== 'solo' && status !== 'ended';
  const { playUIOpen } = useGameSounds();

  useEffect(() => { comeBack(); }, []);
  useEffect(() => {
    if (!started || !built || !arrive()) return;
    const s = useGameStore.getState(), gifts = lent(s), to = company.visit?.to, { card } = useCoop.getState();
    if (to && !company.cameBack) { setCame({ title: t('coop.came.you', { me: nameText(card.name, s.locale), name: to }), colour: card.colour, id: Date.now() }); playUIOpen(); }
    if (gifts.length) s.addNotification?.('coop.lent', 'info', { vars: { gifts: gifts.map((name) => t(`coop.gift.${name}`)).join(t('notice.listSep')) } });
  }, [started, built, status, t]);
  useEffect(() => { if (status === 'ended') { setPicking(false); } }, [status]);
  useEffect(() => { useBand.setState({ friends: together }); return () => useBand.setState({ friends: false, open: false }); }, [together]);
  // One press: what one says; one more: the dances; and one more shuts them.
  const turn = () => { const { open: dancing } = useBand.getState(); useBand.setState({ open: picking }); setPicking(!dancing && !picking); };

  useEffect(() => {
    if (!news) return undefined;
    const vars = { name: whoText(news, useGameStore.getState().locale) };
    const line = NEWS[news.kind];
    if (news.kind === 'join' && !useCoop.getState().open) setCame({ title: t('coop.news.join', vars), colour: COLOURS.findIndex((_, i) => colourHex(i) === news.colour), id: news.id, me: nameText(useCoop.getState().card.name, useGameStore.getState().locale) });
    else if (line) useGameStore.getState().addNotification?.(line, 'info', { vars, each: true });
    const { card, open: strangers } = useCoop.getState(), points = news.kind === 'ping' && !strangers && String(news.name) !== String(card.name);
    if (points) useGameStore.getState().addNotification?.('coop.news.ping', 'info', { vars });
    if (news.kind === 'join' || news.kind === 'knock' || points) playUIOpen();
    if (news.kind !== 'self') return undefined;
    setOwn(isEmote(news.emote) ? news.emote : null);
    const timer = setTimeout(() => setOwn(null), 1800);
    return () => clearTimeout(timer);
  }, [news]);

  useEffect(() => {
    if (!picking || !together) return undefined;
    takeDigits(true); padPlay.tiles = () => setPicking(false);
    return () => { takeDigits(false); padPlay.tiles = null; };
  }, [picking, together]);
  // Only while the player's input is the world's.
  useEffect(() => {
    if (!together) return undefined;
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || !isInputLive(useGameStore.getState(), getInput().active)) return;
      const code = keyOf(e), digit = /^Digit([1-9])$/.exec(e.code);
      if (picking && digit && digitsTaken()) { pick(EMOTE_KINDS[Number(digit[1]) - 1] ?? 'duel'); setPicking(false); }
      else if (code === 'KeyY') turn();
      else if (code === 'KeyN') pointAhead();
      else if (shutIn && (code === 'KeyO' || code === 'KeyP')) leaveHouse(code === 'KeyO');
      else if (knock && code === 'KeyO') letIn(knock.id);
      else if (knock && code === 'KeyP') turnAway(knock.id);
      else if ((code === 'KeyO' || code === 'KeyP') && askedToDuel(useGameStore.getState().duel)) answerDuel(code === 'KeyO');
    };
    window.addEventListener('keydown', down, true);
    padPlay.asked = () => !!knock || shutIn || askedToDuel(useGameStore.getState().duel);
    return () => { window.removeEventListener('keydown', down, true); padPlay.asked = null; };
  }, [together, picking, knock, shutIn]);

  if (status === 'ended') {
    // A phone that slept or changed networks: the host's world may be open still, and the address holds its code.
    const here = problem === 'elsewhere', again = problem === 'lost' || problem === 'idle' || here;
    return (
      <Standstill solid role="alertdialog" testId="coop-ended" title={t(problem === 'back' || problem === 'noline' ? 'coop.holdOn' : 'coop.ended')} text={`${problem ? sayWhy(t, problem, open) : ''} ${t('coop.ended.body')}`}
        action={t(here ? 'coop.playHere' : again ? (open ? 'coop.world.again' : 'coop.again') : 'coop.leave')} onAction={again ? knockAgain : goHome} actionTestId={again ? 'coop-again' : 'coop-home'}>
        {again && !here && <Button size="lg" variant="secondary" onClick={goHome} data-testid="coop-home">{t('coop.leave')}</Button>}
      </Standstill>
    );
  }
  if (!together || !active) return null;
  const keys = mode === 'keys';
  return (
    <div className="hud coop" data-hud={mode}>
      <Party keys={keys} />
      <Mending />
      {came && !knock && <CameIn came={came} keys={keys} />}
      <DuelHud keys={keys} />
      {shutIn && <Asks testId="coop-shut-in" keys={keys} icon="home" line={t('coop.shutIn')} yes={t('coop.hearth')} no={t('coop.notNow')} onYes={() => leaveHouse(true)} onNo={() => leaveHouse(false)} />}
      {knock && (
        <Asks testId="coop-knock" keys={keys} colour={knock.colour} line={t('coop.wants', { name: nameText(knock.name, locale) })}
          yes={t('coop.letIn')} no={t(knock.refused ? 'coop.block' : 'coop.notNow')} onYes={() => letIn(knock.id)} onNo={() => turnAway(knock.id)} />
      )}
      {picking && <EmoteBar keys={keys} onPick={(k) => { if (k === 'dance') turn(); else { pick(k); setPicking(false); } }} />}
      {own && <div className="emote-own"><EmoteIcon kind={own} /></div>}
      {!keys && <button type="button" data-touch-btn className="fp coop-say" aria-label={t('coop.emotes')} aria-expanded={picking} onClick={turn}><Icon name="talk" size={24} /></button>}
    </div>
  );
}
