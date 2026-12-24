// KeepHero.tsx: a hero kept on the server, as the Worlds page shows it (net/keptHero.ts does it): one row, with what can be asked of it.
import { useEffect, useRef, useState } from 'react';
import { useT, type Line } from '../../i18n/i18n.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { nameText } from '../../net/names.ts';
import { readCard } from '../../net/card.ts';
import { agentKey, bringOlder, deviceCode, forgetHero, hasPasskeys, heroMark, keepHere, lookUp, olderSaves, openHere, othersOut, ownPasskey, signOut, stopAgent, useKeptHero, writtenCode } from '../../net/keptHero.ts';
import { lastPlayedText } from '../lastPlayed.ts';
import { Button, Icon } from '../primitives/index.ts';

type Say = (ok: boolean, key: Line) => void;
/** What is asked about, or shown, in the row's place. */
type Now = 'code' | 'more' | 'others' | 'forget' | { shown: string; what: 'hero.deviceWhat' | 'hero.writeWhat' | 'hero.agentWhat' } | { older: { slot: string; at: number }[] } | null;

export function KeepHero({ say, onCame }: { say: Say; onCame: (ids: string[]) => void }) {
  const t = useT();
  const { state, at, agent, problem, short } = useKeptHero(), [card] = useState(readCard), locale = useGameStore((s) => s.locale) || 'en';
  const [now, setNow] = useState<Now>(null), [busy, setBusy] = useState(false), [code, setCode] = useState(''), [byCode, setByCode] = useState(false);
  const arrived = useRef(onCame);
  arrived.current = onCame;
  useEffect(() => { void lookUp().then((ids) => { if (ids.length) arrived.current(ids); }); }, []);
  useEffect(() => { if (problem) say(false, `hero.why.${problem}`); }, [problem, say]);
  if (!state || state === 'none') return null;

  const name = nameText(card.name, locale);
  /** Do it, with the buttons off meanwhile. `then` is for when it went well. */
  const act = <T,>(what: () => Promise<T | null>, then: (got: T) => void) => { setBusy(true); void what().then((got) => { setBusy(false); if (got !== null) then(got); }); };
  const done = (key: Line) => () => { setNow(null); say(true, key); };
  const came = (ids: string[]) => { setNow(null); setCode(''); say(true, 'hero.came'); onCame(ids); };
  const button = (key: Line, does: () => void, variant: 'primary' | 'secondary' | 'ghost' | 'danger' = 'secondary') => <Button key={key} variant={variant} disabled={busy} onClick={does} data-testid={key.replace('.', '-')}>{t(key)}</Button>;
  const back = button('worlds.cancel', () => setNow(null));

  const ago = (ms: number) => lastPlayedText(new Date(ms).toISOString(), Date.now(), locale) ?? '';
  let what = null;
  if (now && typeof now === 'object' && 'older' in now) what = (
    <>
      <p>{t(now.older.length ? 'hero.olderAsk' : 'hero.olderNone')}</p>
      {back}
      {now.older.map((o) => <Button key={o.slot} variant="secondary" disabled={busy} data-testid={`hero-older-${o.slot}`} onClick={() => act(() => bringOlder(o.slot), (ids) => { if (ids.length) came(ids); else { setNow(null); say(true, 'hero.olderSame'); } })}>{ago(o.at)}</Button>)}
    </>
  );
  else if (now && typeof now === 'object') what = (
    <>
      <p>{t(now.what)} {now.what === 'hero.agentWhat' && <a className="hero-link" href="/agents.md" target="_blank" rel="noreferrer">{t('hero.agentHow')}</a>}</p>
      <output className="hero-code" data-testid="hero-shown">{now.shown.startsWith('crafty_') ? now.shown : now.shown.match(/.{1,4}/g)?.join(' ')}</output>
      {button('hero.copy', () => { void navigator.clipboard.writeText(now.shown).then(() => say(true, 'hero.copied'), () => say(false, 'worlds.noClipboard')); })}
      {button('hero.done', () => setNow(null), 'primary')}
    </>
  );
  else if (now === 'code') what = (
    <form className="world-name" onSubmit={(e) => { e.preventDefault(); act(() => openHere(code), (ids) => { setByCode(true); came(ids); }); }}>
      <input autoFocus className="field" type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} aria-label={t('hero.code')} placeholder={t('hero.code')} data-testid="hero-code-field" value={code} onChange={(e) => setCode(e.target.value)} />
      <Button type="submit" disabled={busy || code.trim().length < 8} data-testid="hero-open">{t('hero.open')}</Button>
      <Button variant="ghost" onClick={() => setNow(null)}>{t('worlds.cancel')}</Button>
    </form>
  );
  else if (now === 'others') what = <><p>{t('hero.othersAsk')}</p>{back}{button('hero.others', () => act(othersOut, done('hero.othersDone')), 'primary')}</>;
  else if (now === 'forget') what = <><p>{t('hero.forgetAsk')}</p>{back}{button('hero.forget', () => act(forgetHero, done('hero.forgotten')), 'danger')}</>;
  else if (state === 'out') what = (
    <>
      <p>{t('hero.what')} <a className="hero-link" href="/privacy.html" target="_blank" rel="noreferrer">{t('hero.privacy')}</a></p>
      {hasPasskeys() && button('hero.save', () => act(() => keepHere(name), done('hero.kept')), 'primary')}
      {hasPasskeys() && button('hero.have', () => act(() => openHere(), came))}
      {button('hero.haveCode', () => setNow('code'))}
    </>
  );
  else what = (
    <>
      <p><b>{t('hero.kept')}</b><br />{at > 0 && t('hero.keptWhen', { when: ago(at) })}{short && <> {t(`hero.short.${short}`)}</>}</p>
      {byCode && hasPasskeys() && button('hero.passkey', () => act(() => ownPasskey(name), () => { setByCode(false); say(true, 'hero.kept'); }), 'primary')}
      {button('hero.device', () => act(deviceCode, (shown) => setNow({ shown, what: 'hero.deviceWhat' })))}
      {button('hero.write', () => act(writtenCode, (shown) => setNow({ shown, what: 'hero.writeWhat' })))}
      {button(now === 'more' ? 'hero.less' : 'hero.more', () => setNow(now === 'more' ? null : 'more'), 'ghost')}
      {now === 'more' && (
        <div className="hero-more">
          {button('hero.older', () => act(olderSaves, (older) => setNow({ older })))}
          {button('hero.agent', () => act(() => agentKey(card), (shown) => setNow({ shown, what: 'hero.agentWhat' })))}
          {agent && button('hero.agentStop', () => act(stopAgent, done('hero.agentStopped')))}
          {button('hero.others', () => setNow('others'))}
          {button('hero.out', () => act(signOut, done('hero.outDone')))}
          {button('hero.forget', () => setNow('forget'))}
          <a className="hero-link" href="/privacy.html" target="_blank" rel="noreferrer">{t('hero.privacy')}</a>
          <small>{t('hero.mark', { n: heroMark() })}</small>
        </div>
      )}
    </>
  );
  return (
    <div className="cut lit-row world" data-testid="hero-kept" data-state={state} aria-busy={busy}>
      <Icon name="shield" size={30} className={state === 'in' ? 'text-accent' : 'text-text-muted'} />
      <div className="world-ask" role="group" aria-label={t('hero.save')}>{what}</div>
    </div>
  );
}
