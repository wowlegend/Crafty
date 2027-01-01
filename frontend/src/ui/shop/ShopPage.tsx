// ShopPage.tsx: the player's own storybook, and beside it the pack that it comes in: what is in it, who pays, and what came of it. The book is the shop's window: its first pages are theirs to
// read before anybody speaks of money. Nothing here hurries, and every step has its way back. What can be owned and what a payment came to is the server's to say (shop/till.ts).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PAGE } from '../../book/page.ts';
import { pdf, type PdfPage } from '../../book/pdf.ts';
import { saveFile, shareFile, sharesFile } from '../../game/keepFile.ts';
import { chooseLook } from '../../game/looks.ts';
import { useT, type Line } from '../../i18n/i18n.ts';
import { insideApp, isIos } from '../../input/insideApp.ts';
import { readCard } from '../../net/card.ts';
import { hasPasskeys, keepHere, openHere, useKeptHero } from '../../net/keptHero.ts';
import { nameText } from '../../net/names.ts';
import { mergeStrings } from '../../night/nightStrings.ts';
import { tell, untell } from '../../shop/offers.ts';
import { cameBack, giveBack, pay, priceOf, readMine, readSale, useTill, wishLink } from '../../shop/till.ts';
import { SHOP_WORDS } from '../../shop/words.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { Book } from '../book/Book.tsx';
import type { Press } from '../book/press.ts';
import { useStory } from '../book/useStory.ts';
import { count } from '../../utils/counts.ts';
import { Button, Icon, Modal } from '../primitives/index.ts';
import type { IconName } from '../primitives/Icon.tsx';
import './shop.css';

mergeStrings(SHOP_WORDS);
/** Pages anybody may read: the cover, the verse and two chapters. */
const FREE = 4;
/** While somebody waits for a grown-up to pay, it is asked so often whether they have. */
const ASK_MS = 20_000;
const HOLDS: readonly (readonly [IconName, 'book' | 'cape' | 'lamp' | 'mark'])[] = [['book', 'book'], ['hide', 'cape'], ['fire', 'lamp'], ['wall', 'mark']];

type At = 'offer' | 'pack' | 'keep' | 'who' | 'link' | 'own' | 'refund' | 'refunded' | 'back';

/** The whole book as a file: at once where the browser saves one, and on an iPhone at the next press, which alone may open its sheet. */
function usePrint(press: Press | null, title: string) {
  const [at, setAt] = useState<{ n: number } | { ready: File } | 'done' | 'no' | null>(null);
  const shares = isIos() || insideApp() !== null;
  const hand = async (file: File) => { if (!shares || !sharesFile(file)) saveFile(file); else if (await shareFile(file) !== 'shared') return; setAt('done'); };
  const make = async () => {
    if (!press) return;
    if (at && typeof at === 'object' && 'ready' in at) { await hand(at.ready); return; }
    setAt({ n: 1 });
    try {
      const pages: PdfPage[] = [];
      await press.print((p, i) => { pages.push(p); setAt({ n: Math.min(press.pages.length, i + 2) }); });
      const file = new File([pdf(pages, title)], `${title.replace(/[\\/:*?"<>|]/g, '')}.pdf`, { type: 'application/pdf' });
      if (shares) setAt({ ready: file }); else await hand(file);
    } catch (err) { console.warn('the PDF', err); setAt('no'); }
  };
  return { at, make };
}

export function ShopPage({ onClose }: { onClose: () => void }) {
  const t = useT(), locale = useGameStore((s) => s.locale) || 'en', from = useGameStore((s) => s.shopAt);
  const { state: kept, owns, problem } = useKeptHero(), { items, bought, why, busy, back, contact, seller } = useTill();
  const owned = owns.includes('founder'), hero = nameText(readCard().name, locale), press = useStory();
  const [at, setAt] = useState<At>(back ? 'back' : owned ? 'own' : from === 'dawn' || from === 'ending' ? 'offer' : 'pack');
  const [link, setLink] = useState<string | null>(null), [copied, setCopied] = useState(false), [keeping, setKeeping] = useState(false);
  const sale = items?.find((i) => i.item === 'founder'), price = sale ? priceOf(sale, locale) : '', { at: printing, make } = usePrint(press, press?.pages[0]?.title ?? '');
  const say = (key: Line, vars: Record<string, string | number> = {}) => t(key, { hero, price, contact, ...vars });

  useEffect(() => { void (owned ? readMine() : Promise.resolve()).then(readSale); }, [owned]); // the sale says where to write with a question, which who has paid may have too
  // Somebody else paid while this page was up, or on another day: thanked here, once, by what it brings.
  useEffect(() => { if (owned && ['link', 'who', 'pack', 'offer', 'keep'].includes(at)) { useTill.setState({ back: { state: 'paid', item: 'founder', session: '' } }); setAt('back'); } }, [owned, at]);
  useEffect(() => { if (at !== 'link') return undefined; const ask = setInterval(() => { if (document.visibilityState === 'visible') void readMine(); }, ASK_MS); return () => clearInterval(ask); }, [at]);
  const paid = back?.state === 'paid' && owned;
  useEffect(() => { if (paid) { tell('welcome'); chooseLook('cape', 1); chooseLook('lamp', 1); count('bought'); } }, [paid]);
  useEffect(() => { if (at === 'offer') count('shown'); else if (at === 'pack' && price) count('shop'); }, [at, price]);

  const step = useRef<HTMLDivElement>(null);
  useEffect(() => { step.current?.scrollTo?.(0, 0); step.current?.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true }); }, [at, back?.state]);

  const close = () => { useTill.setState({ back: null, why: null }); onClose(); };
  const done = () => { useTill.setState({ back: null }); setAt(owned ? 'own' : 'pack'); };
  const want = () => setAt(kept === 'in' ? 'who' : 'keep');
  const keep = (how: () => Promise<unknown>) => { setKeeping(true); void how().then((ok) => { setKeeping(false); if (ok && useKeptHero.getState().state === 'in') { void readMine(); setAt('who'); } }); };
  const ask = async () => { const made = await wishLink('founder'); if (made) { setLink(made); setAt('link'); } };
  const send = async () => { if (link) try { await navigator.share({ title: say('shop.title'), url: link }); } catch { /* looked at and closed */ } };
  const copy = async () => { if (link) try { await navigator.clipboard.writeText(link); setCopied(true); } catch { /* it stands there to be copied by hand */ } };

  const last = bought.find((b) => b.state === 'paid' && b.until && b.until > Date.now()), till = last?.until ? new Date(last.until).toLocaleDateString(locale, { day: 'numeric', month: 'long' }) : '';
  const go = (key: Line, does: () => void, more: Partial<Parameters<typeof Button>[0]> & { 'data-first'?: boolean } = {}) => <Button data-testid={key.replaceAll('.', '-')} onClick={does} {...more}>{say(key)}</Button>;
  const toPack = go('shop.back', () => setAt('pack'), { variant: 'ghost' });
  // That something was not paid is said where somebody is about to pay. Whoever owns it, or waits for a grown-up, is not told of a question that went unheard.
  const trouble = ['pack', 'keep', 'who'].includes(at) ? why : at === 'refund' && why ? (why === 'offline' || why === 'stripe' ? 'later' as const : why) : null;

  let says: ReactNode;
  if (at === 'back' && back) says = {
    asking: <><h2>{say('shop.asking')}</h2><div className="shop-wait" role="progressbar" /></>,
    open: <><h2>{say('shop.asking')}</h2><div className="shop-wait" role="progressbar" /></>,
    paid: <><Icon name="ember" size={44} className="shop-flame" /><h2>{say('shop.thanks')}</h2><p>{say('shop.thanks.text')}</p><div className="shop-go">{go('shop.thanks.read', done, { size: 'lg', 'data-first': true })}</div></>,
    no: <><h2>{say('shop.no')}</h2><p>{say('shop.no.text')}</p><div className="shop-go">{go('shop.back', done, { 'data-first': true })}{go('shop.close', close, { variant: 'ghost' })}</div></>,
    over: <><h2>{say('shop.no')}</h2><p>{say('shop.no.text')}</p><div className="shop-go">{go('shop.back', done)}{go('shop.close', close, { variant: 'ghost' })}</div></>,
    back: <><h2>{say('shop.returned')}</h2><p>{say('shop.returned.text')}</p><div className="shop-go">{go('shop.back', done)}</div></>,
    unheard: <><h2>{say('shop.unheard')}</h2><p>{say('shop.unheard.text')}</p><div className="shop-go">{go('shop.again', () => void cameBack(back.session))}{go('shop.close', close, { variant: 'ghost' })}</div></>,
  }[back.state];
  else if (at === 'offer') says = (
    <>
      <h2>{say(from === 'ending' ? 'shop.ending.title' : 'shop.dawn.title')}</h2>
      <p>{say(from === 'ending' ? 'shop.ending.text' : 'shop.dawn.text')}</p>
      <div className="shop-go">{go('shop.look', () => setAt('pack'), { size: 'lg' })}{go('shop.later', close, { variant: 'secondary', size: 'lg', 'data-first': true })}</div>
    </>
  );
  else if (at === 'keep') says = (
    <>
      <h2>{say('shop.keep')}</h2>
      {kept === 'none' ? <p>{say('shop.why.shut')}</p> : hasPasskeys() ? <p>{say('shop.keep.text')}</p> : <p>{say('shop.keep.cannot')}</p>}
      {problem && <p className="shop-why" role="alert">{t(`hero.why.${problem}`)}</p>}
      <div className="shop-go">
        {hasPasskeys() && go('shop.keep.do', () => keep(() => keepHere(hero)), { disabled: keeping, 'data-first': true })}
        {hasPasskeys() && go('shop.keep.have', () => keep(() => openHere()), { variant: 'secondary', disabled: keeping })}
        {toPack}
      </div>
    </>
  );
  else if (at === 'who') says = (
    <>
      <h2>{say('shop.who')}</h2>
      <div className="shop-who">
        <button type="button" className="cut lit-row" data-testid="shop-adult" disabled={busy} onClick={() => void pay('founder')}><Icon name="lock" size={26} /><b>{say('shop.who.adult')}</b><span>{say('shop.who.adult.text')}</span></button>
        <button type="button" className="cut lit-row" data-testid="shop-child" disabled={busy} onClick={() => void ask()}><Icon name="gift" size={26} /><b>{say('shop.who.child')}</b><span>{say('shop.who.child.text')}</span></button>
      </div>
      <p className="shop-small" role="status">{say(busy ? 'shop.going' : 'shop.who.note')} {seller === 'stripe' && say('shop.sold.stripe')}</p>
      <div className="shop-go">{toPack}</div>
    </>
  );
  else if (at === 'link') says = (
    <>
      <h2>{say('shop.link')}</h2>
      <p>{say('shop.link.text')}</p>
      <output className="shop-link" data-testid="shop-link">{link}</output>
      <div className="shop-go">
        {typeof navigator.share === 'function' && go('shop.link.send', () => void send())}
        {go(copied ? 'shop.link.copied' : 'shop.link.copy', () => void copy(), { variant: 'secondary' })}
        {toPack}
      </div>
    </>
  );
  else if (at === 'refund') says = (
    <>
      <h2>{say('shop.refund.ask')}</h2>
      <p>{say('shop.refund.text')}</p>
      <div className="shop-go">
        {go('shop.refund.no', () => setAt('own'), { 'data-first': true })}
        {go('shop.refund.yes', () => { if (last) void giveBack(last.id).then((ok) => { if (ok) { untell('welcome'); setAt('refunded'); } }); }, { variant: 'danger', disabled: busy || !last })}
      </div>
    </>
  );
  else if (at === 'refunded') says = <><h2>{say('shop.returned')}</h2><p>{say('shop.refund.done')}</p><div className="shop-go">{go('shop.close', close)}</div></>;
  else if (at === 'own') {
    const busyPrinting = !!printing && typeof printing === 'object' && 'n' in printing;
    says = (
      <>
        <h2>{say('shop.own', { hero })}</h2>
        <p>{say('shop.own.text')}</p>
        <div className="shop-go">
          <Button variant="primary" disabled={!press || busyPrinting} data-testid="shop-pdf" onClick={() => void make()}><Icon name={printing === 'done' ? 'check' : 'save'} size={20} />
            {busyPrinting ? say('shop.pdf.at', { n: printing.n, of: press?.pages.length ?? 0 }) : printing === 'done' ? say('shop.pdf.done') : printing && typeof printing === 'object' ? say('shop.pdf.ready') : say('shop.pdf')}
          </Button>
        </div>
        {printing === 'no' && <p className="shop-why" role="alert">{say('shop.pdf.no')}</p>}
        <div className="shop-foot">
          {last && <p className="shop-small">{say('shop.refund.till', { when: till })} <button type="button" className="hero-link" data-testid="shop-refund" onClick={() => setAt('refund')}>{say('shop.refund')}</button></p>}
          {contact && <p className="shop-small">{say('shop.help')}</p>}
        </div>
      </>
    );
  } else says = (
    <>
      <h2>{say('shop.title')}</h2>
      <p>{say('shop.what')}</p>
      <ul className="shop-holds">{HOLDS.map(([icon, id]) => <li key={id}><Icon name={icon} size={28} /><div><b>{say(`shop.founder.${id}`)}</b><span>{say(`shop.founder.${id}.text`)}</span></div></li>)}</ul>
      <p className="shop-small">{say('shop.fair')}</p>
      <div className="shop-go">
        <Button size="lg" data-testid="shop-buy" disabled={!sale || busy} onClick={want}>{sale ? say('shop.buy') : say('shop.asks')}</Button>
        {go('shop.later', close, { variant: 'ghost' })}
      </div>
    </>
  );

  return (
    <Modal testId="shop-page" label={say('shop.title')} dismissOnBackdrop={at === 'offer'} className="shop-page fixed inset-0 z-[310] select-none animate-fade-in" onClose={close}>
      <div className="shop" data-at={at} style={{ '--shape': PAGE.w / PAGE.h } as React.CSSProperties}>
        <div className="shop-book">
          {press && <Book press={press} free={owned ? Infinity : at === 'offer' ? 1 : FREE} seal={<div className="book-seal"><Icon name="ember" size={40} />{say('shop.seal')}</div>} />}
        </div>
        <div ref={step} className="shop-says" aria-live="polite">
          {says}
          {trouble && <p className="shop-why" role="alert" data-testid="shop-why" data-why={trouble}>{say(`shop.why.${trouble}`)}</p>}
        </div>
      </div>
      <button type="button" className="shop-close" aria-label={t('ui.close')} data-testid="shop-close" onClick={close}><Icon name="close" size={20} /></button>
    </Modal>
  );
}
