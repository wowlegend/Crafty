// The way to the whole screen on a phone whose browser gives none (input/fullScreen.ts needsIcon): the game's own icon on the
// home screen. The title offers it once; the steps stay in the settings. iOS gives that icon a storage of its own, so
// the page takes the player's worlds along first (game/worldCode.ts).
import { useEffect, useState, type ReactNode } from 'react';
import { m } from 'framer-motion';
import { useT } from '../i18n/i18n.ts';
import { packWorlds, worldsWorthTaking } from '../game/worldCode.ts';
import { MenuPage, Heading } from './menu/MenuPage.jsx';
import { Button, Icon } from './primitives/index.ts';
import { homeOffered, markHomeOffered } from './homeOffered.ts';

const Step = ({ n, picture, name, what, children }: { n: number; picture: ReactNode; name: string; what: string; children?: ReactNode }) => (
  <li className="cut lit-row home-step"><span className="home-pic">{picture}</span><div><b><i>{n}</i>{name}</b><small>{what}</small></div>{children}</li>
);
const Mark = () => <img src="/icon-192.png" alt="" width={56} height={56} />;

export function HomeScreenPage({ onClose, onBack }: { onClose: () => void; onBack?: () => void }) {
  const t = useT();
  // Made before the press: the clipboard is given only inside one, and the code takes a moment.
  const [code, setCode] = useState<string | null>(null);
  const [taking] = useState(worldsWorthTaking);
  const [copied, setCopied] = useState(false);
  useEffect(() => { void packWorlds(taking).then(setCode); }, [taking]);
  const copy = () => { if (code) void navigator.clipboard?.writeText(code).then(() => setCopied(true), () => {}); };
  const first = taking.length ? 1 : 0;
  return (
    <MenuPage testId="home-screen-panel" label={t('home.title')} onClose={onClose} onBack={onBack}>
      <Heading>{t('home.title')}</Heading>
      <p className="menu-key">{t('home.lead')}</p>
      <ol className="menu-scroll home-steps">
        {taking.length > 0 && <Step n={1} picture={<Icon name="globe" size={38} />} name={t('home.take')} what={t('home.take.what')}>
          <Button variant={copied ? 'secondary' : 'primary'} disabled={!code} onClick={copy} data-testid="home-copy">{copied && <Icon name="check" size={18} />}{t(copied ? 'home.copied' : 'home.copy')}</Button>
        </Step>}
        <Step n={first + 1} picture={<Icon name="share" size={38} />} name={t('home.share')} what={t('home.share.what')} />
        <Step n={first + 2} picture={<Icon name="to-home" size={38} />} name={t('home.add')} what={t('home.add.what')} />
        <Step n={first + 3} picture={<Mark />} name={t('home.open')} what={t(taking.length ? 'home.open.bring' : 'home.open.what')} />
      </ol>
    </MenuPage>
  );
}

/** The title's one word about it. Closed, opened or passed over for a game, it is not said again. */
export function HomeScreenOffer({ onOpen }: { onOpen: () => void; onClose?: () => void }) {
  const t = useT();
  const [up, setUp] = useState(() => !homeOffered());
  if (!up) return null;
  const done = () => { markHomeOffered(); setUp(false); };
  return (
    <m.aside className="cut home-offer" data-testid="home-offer" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.2, duration: 0.4 }}>
      <Mark />
      <div><b>{t('home.title')}</b><p>{t('home.lead')}</p><Button size="sm" variant="secondary" onClick={() => { done(); onOpen(); }} data-testid="home-offer-how">{t('home.how')}</Button></div>
      <button type="button" className="home-offer-no" aria-label={t('home.no')} onClick={done} data-testid="home-offer-no"><Icon name="close" size={18} /></button>
    </m.aside>
  );
}
