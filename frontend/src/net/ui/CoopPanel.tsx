import React, { useEffect, useState } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { useT, type Line } from '../../i18n/i18n.ts';
import { Button, Icon, Key, Panel } from '../../ui/primitives/index.ts';
import { Counter } from '../../ui/menu/Counter.jsx';
import { heldBack } from '../../ui/map/places.ts';
import { nameText, whoText } from '../names.ts';
import { closeWorld, endVillage, goBackTo, goHome, goTo, hide, hideBuilds, letIn, newCode, newLink, openWorld, putOutFor, removeFriend, report, showBuilds, toHearth, turnAway, useCoop, type Problem as Why } from '../session.ts';
import { normalizeCode } from '../signal.ts';
import { CODE_LENGTH } from '../../../api/_coop/rooms.js';
import { openHere } from '../openLink.ts';
import { isVillage, NEW_VILLAGE, villages } from '../village.ts';
import { usePad } from '../../input/pad.ts';
import { isTouchDevice } from '../../input/touchDevice';
import { mergeStrings } from '../../night/nightStrings.js';
import { BRAND } from '../../theme/brand.ts';
import { CardPicker, Gem } from './CardPicker.tsx';
import { SendAgent } from './SendAgent.tsx';
import { sayWhy } from './whyLine.ts';
import { COOP_STRINGS } from './coopStrings.ts';

mergeStrings(COOP_STRINGS);

function Send({ link, says }: { link: string; says?: Line }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const share = isTouchDevice() && !!navigator.share;
  const send = async () => {
    try {
      if (share) { await navigator.share({ title: BRAND.name, url: link }); return; }
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch { /* closed the sheet, or no clipboard: the code is on the screen */ }
  };
  return <Button size="lg" onClick={send} data-testid="coop-copy">{copied && <Icon name="check" size={20} />}{t(copied ? 'coop.copied' : says ?? (share ? 'coop.share' : 'coop.copy'))}</Button>;
}

function Invite({ code, link }: { code: string; link: string }) {
  const t = useT();
  return (
    <>
      <div className="menu-key">{t('coop.code')}</div>
      <div className="friends-code" data-testid="coop-code">{code}</div>
      <Send link={link} />
      <p>{t('coop.howto')} {t('coop.direct')}</p>
      <div className="friends-new"><Button variant="ghost" onClick={() => newCode()} data-testid="coop-new-code">{t('coop.newCode')}</Button>{t('coop.newCode.about')}</div>
    </>
  );
}

function JoinByCode() {
  const t = useT();
  const [text, setText] = useState(''), [wrong, setWrong] = useState(false);
  const go = async () => {
    const code = normalizeCode(text);
    if (!code) { setWrong(true); return; }
    // At an address the game had before, friends are at the new one's door (game/newHome.ts).
    location.assign(`${(await window.__home)?.open === true ? BRAND.url : '/'}?join=${encodeURIComponent(code)}`);
  };
  /** Of a pasted link the code is what is left. */
  const typed = (said: string) => { setText((said.length > CODE_LENGTH * 2 && normalizeCode(said)) || said.toUpperCase()); setWrong(false); };
  return (
    <section className="friends-side">
      <label className="menu-h" htmlFor="coop-code-in">{t('coop.enterCode')}</label>
      <form className="friends-join" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <input id="coop-code-in" className="field" value={text} onChange={(e) => typed(e.target.value)} onKeyDown={(e) => e.stopPropagation()} maxLength={400} aria-invalid={wrong || undefined} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
        <Button type="submit" variant="secondary" disabled={!text.trim()}>{t('coop.join.short')}</Button>
      </form>
      {wrong && <p className="friends-problem" role="alert">{t('coop.badCode')}</p>}
    </section>
  );
}

/** The way into a world open to all, where this site has them. */
function OpenWorldWay() {
  const t = useT();
  const [there, setThere] = useState({ all: false, villages: false }), [mine, ...more] = villages();
  useEffect(() => { openHere().then(setThere, () => {}); }, []);
  const go = (to: string) => { location.search = `open=${to}`; };
  return there.all && (<>
    {there.villages && (
      <section className="friends-side">
        <h3 className="menu-h">{t('coop.village.title')}</h3>
        <p>{t('coop.village.about')}</p>
        {mine && <Button size="lg" onClick={() => go(mine)} data-testid="coop-village">{t('coop.village.back')}</Button>}
        {more.map((v) => <Button key={v} size="sm" variant="ghost" onClick={() => go(v)}>{t('coop.village.other', { n: v.slice(-4) })}</Button>)}
        <Button size={mine ? 'sm' : 'lg'} variant={mine ? 'ghost' : 'primary'} onClick={() => go(NEW_VILLAGE)} data-testid="coop-village-new">{t('coop.village.new')}</Button>
      </section>
    )}
    <section className="friends-side">
      <h3 className="menu-h">{t('coop.world.title')}</h3>
      <p>{t('coop.world.about')} <a className="hero-link" href="/privacy.html" target="_blank" rel="noreferrer">{t('coop.kept')}</a></p>
      <Button size="lg" onClick={() => { location.search = 'open'; }} data-testid="coop-world">{t('coop.world.go')}</Button>
    </section>
  </>);
}

const Problem = ({ problem }: { problem: Why | null }) => {
  const t = useT(), open = useCoop((s) => s.open);
  return problem ? <p className="friends-problem" role="alert">{sayWhy(t, problem, open)}</p> : null;
};

/** What is asked about: ending it, or else the hour of a copy. */
const ENDS = -1;
/** What whoever started a village may do about it, beside asking somebody to leave. */
function YourVillage({ copies, onClose }: { copies: [at: number, blocks: number][]; onClose: () => void }) {
  const t = useT(), locale = useGameStore((s) => s.locale), [ask, setAsk] = useState<number | null>(null);
  const when = (at: number) => new Date(at).toLocaleString(locale, { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return (
    <div className="friends-new" data-testid="coop-village-yours">
      <b>{t('coop.village.yours')}</b>
      <Button variant="secondary" onClick={newLink} data-testid="coop-village-link">{t('coop.village.link')}</Button>{t('coop.village.linkAbout')}
      {copies.map(([at, n]) => (ask === at ? (
        <React.Fragment key={at}>
          <p>{when(at)}. {t('coop.village.backAsk')}</p>
          <Button variant="danger" onClick={() => { goBackTo(at); onClose(); }} data-testid="coop-village-back-yes">{t('coop.village.backYes')}</Button>
          <Button variant="ghost" onClick={() => setAsk(null)}>{t('coop.notNow')}</Button>
        </React.Fragment>
      ) : <Button key={at} variant="ghost" onClick={() => setAsk(at)} data-testid="coop-village-back">{t('coop.village.backTo', { when: when(at), n: n.toLocaleString(locale) })}</Button>))}
      {ask === ENDS ? (
        <>
          <p>{t('coop.village.endAsk')}</p>
          <Button variant="danger" onClick={() => { endVillage(); onClose(); }} data-testid="coop-village-end-yes">{t('coop.village.end')}</Button>
          <Button variant="ghost" onClick={() => setAsk(null)}>{t('coop.notNow')}</Button>
        </>
      ) : <Button variant="ghost" onClick={() => setAsk(ENDS)} data-testid="coop-village-end">{t('coop.village.end')}</Button>}
    </div>
  );
}

/** The friends page: open the world, see who knocks and who is here; for a guest, the way home. */
export function CoopPanel({ onClose }: { onClose: () => void }) {
  const t = useT(), pad = usePad();
  const { role, status, problem, code, link, requests, friends, open, hidden, lessBuilt, started: starter } = useCoop();
  const [about, setAbout] = useState<{ id: number; told: boolean } | null>(null);
  const [stays, setStays] = useState<{ id: number; why: Line } | null>(null); // why this player can't go to that friend now
  const locale = useGameStore((s) => s.locale);
  const started = useGameStore((s) => s.gameStarted);
  const solo = role === 'solo', Night = useGameStore((s) => s.lordViews?.Send);
  const host = friends.find((f) => f.id === 0), village = open && isVillage(link?.split('=').pop());
  return (
    <Counter testId="coop-panel" icon="heart" label={t('coop.title')} title={t(village ? 'coop.village.title' : open ? 'coop.world.title' : 'coop.title')} who={t(village ? 'coop.village.about' : open ? 'coop.world.about' : 'coop.about')} onClose={onClose} className="friends">
      <div className="friends-main">
        {Night && <Night />}
        {solo && status !== 'ended' && (
          <>
            <div className="menu-key">{t('coop.you')}</div>
            <CardPicker />
            <Problem problem={problem} />
            <Button size="lg" onClick={openWorld} disabled={status === 'opening'} data-testid="coop-open">{t(status === 'opening' ? 'coop.opening' : 'coop.open')}</Button>
          </>
        )}
        {role === 'host' && <>{code && link && <Invite key={code} code={code} link={link} />}<Problem problem={problem} /></>}
        {role === 'guest' && (
          <>
            {host && <Gem colour={host.colour} className="me-gem" />}
            <div className="me-name">{village ? t('coop.village.in') : open ? (link ? t('coop.world.name', { n: /\d+$/.exec(link)?.[0] ?? '' }) : t('coop.world.in')) : t('coop.visiting', { name: nameText(host?.name, locale) })}</div>
            {open && link && <Send link={link} says="coop.world.bring" />}
            {open && <Button variant="secondary" size="lg" onClick={() => { toHearth(); onClose(); }} data-testid="coop-hearth">{t('coop.hearth')}</Button>}
            <Button variant="secondary" size="lg" onClick={goHome} data-testid="coop-leave">{t('coop.leave')}</Button>
            {open && (
              <div className="friends-new">
                <Button variant="secondary" onClick={() => { hideBuilds(); onClose(); }} data-testid="coop-builds">{t(village ? 'coop.village.hide' : 'coop.builds.hide')}</Button>{t('coop.builds.about')}
                {lessBuilt && <Button variant="ghost" onClick={() => { showBuilds(); onClose(); }} data-testid="coop-builds-show">{t('coop.builds.show')}</Button>}
              </div>
            )}
            {village && starter && <YourVillage copies={starter.copies} onClose={onClose} />}
          </>
        )}
      </div>
      {solo && !started && <div className="friends-side"><OpenWorldWay /><SendAgent /><JoinByCode /></div>}
      {!solo && (
        <section className="friends-side">
          {requests.map((r) => (
            <Panel key={r.id} variant="raise" className="friend-row friend-knock" data-testid="coop-request">
              <Gem colour={r.colour} />
              <b>{t('coop.wants', { name: nameText(r.name, locale) })}</b>
              <Button onClick={() => letIn(r.id)} data-testid="coop-let-in">{t('coop.letIn')}</Button>
              <Button variant="secondary" onClick={() => turnAway(r.id)}>{t(r.refused ? 'coop.block' : 'coop.notNow')}</Button>
            </Panel>
          ))}
          <h3 className="menu-h">{t('coop.here')}</h3>
          {friends.length === 0 && <p className="menu-key">{t(village ? 'coop.village.nobody' : open ? 'coop.world.nobody' : 'coop.nobody')}</p>}
          {friends.map((f) => (
            <Panel key={f.id} variant="base" className="friend-row" data-testid="coop-friend">
              <Gem colour={f.colour} />
              <b>{whoText(f, locale)}</b>
              <small>{f.here ? t('coop.level', { n: f.level }) : t('coop.arriving')}</small>
              {!open && f.here !== false && started && (
                <>
                  {stays?.id === f.id && <small className="friend-said" role="status">{t(stays.why)}</small>}
                  <Button size="sm" variant="secondary" onClick={() => { const why = heldBack(useGameStore.getState(), 'friend') ?? goTo(f.id); if (why) setStays({ id: f.id, why }); else onClose(); }} data-testid="coop-go-to">{t('coop.goTo')}</Button>
                </>
              )}
              {role === 'host' && <Button size="sm" variant="ghost" onClick={() => removeFriend(f.id)}>{t('coop.remove')}</Button>}
              {open && (about?.id === f.id ? (about.told ? !village && <small className="friend-said" role="status">{t('coop.reported')}</small> : (
                <>
                  <small className="friend-said">{t(village ? 'coop.village.outAsk' : 'coop.reportAsk')}</small>
                  <Button size="sm" variant="secondary" onClick={() => setAbout(null)}>{t('coop.notNow')}</Button>
                  <Button size="sm" variant="danger" onClick={() => { if (village) putOutFor(f.id); else report(f.id); setAbout({ id: f.id, told: true }); }} data-testid="coop-report-yes">{t(village ? 'coop.remove' : 'coop.report')}</Button>
                </>
              )) : (
                <>
                  <Button size="sm" variant="ghost" onClick={() => hide(f.id, !hidden.has(f.id))} data-testid="coop-hide">{t(hidden.has(f.id) ? 'coop.show' : 'coop.hide')}</Button>
                  {(!village || starter) && <Button size="sm" variant="ghost" onClick={() => setAbout({ id: f.id, told: false })} data-testid="coop-report">{t(village ? 'coop.remove' : 'coop.report')}</Button>}
                </>
              ))}
            </Panel>
          ))}
          {(pad || !isTouchDevice()) && <p className="friends-keys"><span><Key>Y</Key>{t('coop.key.say')}</span><span><Key>N</Key>{t('coop.key.point')}</span></p>}
          {role === 'host' && <Button variant="ghost" onClick={closeWorld} data-testid="coop-close">{t('coop.close')}</Button>}
        </section>
      )}
    </Counter>
  );
}
