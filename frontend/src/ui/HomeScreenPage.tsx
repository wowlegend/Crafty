// The game's own icon on the home screen, or in a Mac's Dock: the way to the whole screen on a phone whose browser gives none (input/fullScreen.ts
// needsIcon), and out of Safari's reach, which deletes the worlds of a game nobody opens for a week (keepWorlds.ts). The title offers it once; the
// steps stay in the settings and on the Worlds page. Either has a storage of its own. On an iPhone or an iPad the game's address carries the
// player's worlds while this page is open (game/worldCode.ts), and an icon made of it opens with them (game/worldArrival.ts); a Mac's Dock opens the
// address in the manifest, so there they are copied by hand.
import { useEffect, useState, type ReactNode } from 'react';
import { m } from 'framer-motion';
import { useT } from '../i18n/i18n.ts';
import { keepAsFile, linkOf, packWorlds, toClipboard, worldsWorthTaking } from '../game/worldCode.ts';
import { isTouchDevice } from '../input/touchDevice.ts';
import { savePosition } from '../game/saveSchema.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { MenuPage, Heading } from './menu/MenuPage.jsx';
import { Button, Icon } from './primitives/index.ts';
import { needsIcon } from '../input/fullScreen.ts';
import { byDock, homeSaid, homeWord, safariForgets } from './keepWorlds.ts';

/** The longest address an icon was seen to keep whole (scripts/visual/home-screen.mjs --probe). Worlds that need more are copied by hand. */
const ICON_HOLDS = 600_000;

const Step = ({ n, picture, name, what, children }: { n: number; picture: ReactNode; name: string; what: string; children?: ReactNode }) => (
  <li className="cut lit-row home-step"><span className="home-pic">{picture}</span><div><b><i>{n}</i>{name}</b><small>{what}</small></div>{children}</li>
);
const Mark = () => <img src="/warden-192.webp" alt="" width={56} height={56} />;

/** The page's address with the worlds behind it, for as long as this is on. The icon opens it, since such a browser is given no manifest (index.html). */
function carryInAddress(code: string) {
  const was = location.href;
  history.replaceState(history.state, '', `${location.pathname}#${code}`); // and nothing else of it: an invitation is over long before the icon is
  return () => history.replaceState(history.state, '', was);
}

export function HomeScreenPage({ onClose, onBack }: { onClose: () => void; onBack?: () => void }) {
  const t = useT();
  // Made before the press: the clipboard is given only inside one, and the code takes a moment.
  const [code, setCode] = useState<string | null>(null);
  const [taking] = useState(worldsWorthTaking);
  const [copied, setCopied] = useState<boolean | null>(null); // false: this browser gives no clipboard, so they go as a file
  useEffect(() => {
    const s = useGameStore.getState();
    if (s.gameStarted) s.saveActiveWorld(savePosition(s)); // as it is now, not as it was last saved
    void packWorlds(worldsWorthTaking()).then(setCode);
  }, []);
  const [dock] = useState(byDock), forgets = safariForgets();
  const byHand = !!code && (dock || code.length > ICON_HOLDS);
  useEffect(() => (code && !byHand ? carryInAddress(code) : undefined), [code, byHand]);
  const copy = () => { if (code) void toClipboard(linkOf(code)).then(setCopied); };
  const [kept, setKept] = useState(false);
  const keep = () => { if (code) void keepAsFile(code, isTouchDevice()).then(setKept); };
  const first = byHand ? 1 : 0, title = t(forgets ? 'home.keep' : 'home.title');
  return (
    <MenuPage testId="home-screen-panel" label={title} onClose={onClose} onBack={onBack}>
      <Heading>{title}</Heading>
      <p className="menu-key">{forgets && t(dock ? 'home.forgets.dock' : 'home.forgets')} {(!forgets || needsIcon()) && t('home.lead')}</p>
      <ol className="menu-scroll home-steps">
        {byHand && <Step n={1} picture={<Icon name="globe" size={38} />} name={t('home.take')} what={t(copied === false ? 'home.take.file' : dock ? 'home.take.dock' : 'home.take.what')}>
          {copied === false
            ? <Button variant={kept ? 'secondary' : 'primary'} onClick={keep} data-testid="home-file">{kept && <Icon name="check" size={18} />}{t('worlds.asFile')}</Button>
            : <Button variant={copied ? 'secondary' : 'primary'} onClick={copy} data-testid="home-copy">{copied && <Icon name="check" size={18} />}{t(copied ? 'home.copied' : 'home.copy')}</Button>}
        </Step>}
        {dock ? <Step n={first + 1} picture={<Icon name="to-home" size={38} />} name={t('home.dock')} what={t('home.dock.what')} /> : <>
          <Step n={first + 1} picture={<Icon name="share" size={38} />} name={t('home.share')} what={t('home.share.what')} />
          <Step n={first + 2} picture={<Icon name="to-home" size={38} />} name={t('home.add')} what={t('home.add.what')} />
        </>}
        <Step n={first + (dock ? 2 : 3)} picture={<Mark />} name={t(dock ? 'home.dock.open' : 'home.open')}
          what={t(byHand ? (copied === false ? (dock ? 'home.dock.file' : 'home.open.file') : dock ? 'home.dock.bring' : 'home.open.bring') : code && taking.length ? 'home.open.with' : 'home.open.what')} />
      </ol>
    </MenuPage>
  );
}

/** The title's one word about it (keepWorlds.ts). */
export function HomeScreenOffer({ onOpen }: { onOpen: () => void; onClose?: () => void }) {
  const t = useT();
  const [word, setWord] = useState(homeWord);
  if (!word) return null;
  const done = () => { homeSaid(); setWord(null); };
  return (
    <m.aside className="cut home-offer" data-testid="home-offer" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.2, duration: 0.4 }}>
      <Mark />
      <div><b>{t(word === 'keep' ? 'home.keep' : 'home.title')}</b><p>{t(word === 'fill' ? 'home.lead' : byDock() ? 'home.forgets.dock' : 'home.forgets')}</p><Button size="sm" variant="secondary" onClick={() => { done(); onOpen(); }} data-testid="home-offer-how">{t('home.how')}</Button></div>
      <button type="button" className="home-offer-no" aria-label={t('home.no')} onClick={done} data-testid="home-offer-no"><Icon name="close" size={18} /></button>
    </m.aside>
  );
}
