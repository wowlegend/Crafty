// InsideAppOffer.tsx: the way out of another app's own browser (input/insideApp.ts), said on the title.
import { useEffect, useState } from 'react';
import { LINK_HOLDS as ANY_LINK_HOLDS, linkOf, packWorlds, toClipboard, worldsWorthTaking } from '../game/worldCode.ts';
import { useT } from '../i18n/i18n.ts';
import { outOf, type Inside } from '../input/insideApp.ts';
import { Button, Icon } from './primitives/index.ts';

/** What a link may carry on its way to another browser; worlds that need more go by the copied link. */
const LINK_HOLDS = 60_000;
/** The title's word to a player whose page is open inside another app (input/insideApp.ts), where nothing they build can be found again: the way to
 *  their own browser, with the worlds they have here. */
export function InsideAppOffer({ inside }: { inside: Inside; onClose?: () => void }) {
  const t = useT();
  const [up, setUp] = useState(true), [copied, setCopied] = useState<boolean | null>(null); // false: this browser gives no clipboard, so the link stands there to be marked
  const [link, setLink] = useState(() => `${location.origin}/`), [way, setWay] = useState(link); // the one that is copied, and the one that is opened
  useEffect(() => {
    const ids = worldsWorthTaking();
    if (ids.length) for (const [most, set] of [[ANY_LINK_HOLDS, setLink], [LINK_HOLDS - 100, setWay]] as const) void packWorlds(ids, false, most).then((code) => { if (code) set(linkOf(code)); }, () => {});
  }, []);
  if (!up) return null;
  const go = () => { const to = outOf(inside, way); if (inside === 'android' || !window.open(to, '_blank')) location.href = to; };
  const copy = () => { void toClipboard(link).then(setCopied); };
  return (
    <aside className="cut home-offer" data-testid="inside-app">
      <img src="/warden-192.webp" alt="" width={56} height={56} />
      <div>
        <b>{t(inside === 'ios' ? 'inside.title.ios' : 'inside.title')}</b><p>{t('inside.lead')}</p>
        {way.length < LINK_HOLDS && <Button size="sm" onClick={go} data-testid="inside-app-go">{t(inside === 'ios' ? 'inside.go.ios' : 'inside.go')}</Button>}{' '}
        <Button size="sm" variant="secondary" onClick={copy} data-testid="inside-app-copy">{t(copied ? 'home.copied' : 'inside.copy')}</Button>
        {copied === false && <><p>{t('inside.byHand')}</p><input autoFocus readOnly className="field" value={link} aria-label={t('inside.byHand')} onFocus={(e) => e.currentTarget.select()} data-testid="inside-app-link" /></>}
        <p>{t('inside.menu')}</p>
      </div>
      <button type="button" className="home-offer-no" aria-label={t('home.no')} onClick={() => setUp(false)} data-testid="inside-app-no"><Icon name="close" size={18} /></button>
    </aside>
  );
}
