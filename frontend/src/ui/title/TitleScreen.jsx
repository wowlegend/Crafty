// The title: the wordmark and a short list over the world itself. The world is the player's own, drawn by the game's canvas
// under this layer and filmed by render/titleView.js; until it is built the painted frontier stands in for it. Pressing
// the first line plays: the list lets go and the camera comes down to the player's eyes.
import { useCallback, useEffect, useRef, useState } from 'react';
import { m } from 'framer-motion';
import { Button, Icon } from '../primitives/index.js';
import { LocaleToggle } from '../LocaleToggle.jsx';
import { useT } from '../../i18n/i18n.js';
import { useGameStore } from '../../store/useGameStore';
import { lastPlayedText } from '../lastPlayed.js';
import { worldName } from '../worldName.ts';
import { goToWorld } from '../../game/worldSwitch.js';
import { net } from '../../net/role.js';
import { recoverFromContextLoss } from '../../game/contextRecovery.js';
import { sessionStore } from '../../game/worldSwitch.js';
import { reloadPage } from '../../game/pageReload.js';
import { Wordmark } from './Wordmark.jsx';
import { TitleBackdrop } from './TitleBackdrop.jsx';

/** The line under Continue: the world's name, its level, and when it was last saved in play. */
function continueCaption(world, t, locale) {
  const parts = [worldName(world, locale), t('menu.level', { n: world.level })];
  const when = lastPlayedText(world.savedAt, Date.now(), locale);
  if (when) parts.push(t('menu.lastPlayed', { when }));
  return parts.filter(Boolean).join(' · ');
}

/** Leave for another world, or say why the browser would not. */
const go = (note) => { const refused = goToWorld(note); if (refused) useGameStore.setState({ titleNotice: refused }); };

/** The page shows a friend's world. */
const visiting = () => !!net.save;

const Line = ({ icon, children, ...props }) => (
  <button type="button" className="title-line" {...props}><Icon name={icon} size={22} className="flex-none" /><span>{children}</span></button>
);

/** How long a browser is given to bring its graphics back before the title reloads the page, and the note that it has. */
const RESTORE_WAIT_MS = 4000;
const RECOVERED = 'crafty_title_recovered';
const recover = () => recoverFromContextLoss({ getState: useGameStore.getState, storage: sessionStore(), reload: reloadPage });

export function TitleScreen({ onPlay, onOpen }) {
  const t = useT();
  const locale = useGameStore((s) => s.locale);
  const world = useGameStore((s) => s.continueWorld);
  const held = useGameStore((s) => s.bootHeld);
  const notice = useGameStore((s) => s.titleNotice);
  const built = useGameStore((s) => s.isSpawnChunkLoaded);
  const pictureHeld = useGameStore((s) => s.pictureHeld);
  // The painting leaves a beat after the world is built and drawn, so the first thing seen through it is a whole land.
  const [reveal, setReveal] = useState(false);
  useEffect(() => {
    if (!built || pictureHeld) return undefined;
    const id = setTimeout(() => setReveal(true), 350);
    return () => clearTimeout(id);
  }, [built, pictureHeld]);

  // Graphics lost behind the title (a phone short of memory): the painting stands in again, and there is no game to lose, so
  // the page recovers by itself when the browser has not. Once a tab, or a phone that loses it every time would loop.
  const lost = useGameStore((s) => s.isWebGLContextLost);
  useEffect(() => {
    if (!lost) return undefined;
    const id = setTimeout(() => {
      const store = sessionStore();
      if (!store || store.getItem(RECOVERED)) return;
      store.setItem(RECOVERED, '1');
      recover();
    }, RESTORE_WAIT_MS);
    return () => clearTimeout(id);
  }, [lost]);

  const list = useRef(null);
  const onKeyDown = useCallback((e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const items = [...list.current.querySelectorAll('button')];
    const at = items.indexOf(document.activeElement);
    items[at < 0 ? 0 : (at + step + items.length) % items.length].focus();
  }, []);
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onKeyDown]);

  return (
    <m.div className="title" data-testid="title-screen" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.45 }}>
      <TitleBackdrop className="title-paint" style={{ opacity: reveal && !lost ? 0 : 1 }} />
      <div className="title-shade" />
      <div className="title-stage">
        <m.div className="title-mark" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: [0.2, 0, 0, 1] }}>
          <Wordmark className="w-full" />
          <p data-testid="title-tagline" className="title-tagline">{t('menu.tagline')}</p>
        </m.div>
        <m.nav ref={list} aria-label={t('a11y.titleMenu')} className="title-list" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.25 }}>
          <div>
            <Button variant="primary" size={null} onClick={lost ? recover : onPlay} className="title-play" data-testid={world ? 'title-continue' : 'title-start'}>
              {world ? t('menu.continue') : t('menu.start')}
            </Button>
            {world && <p data-testid="title-continue-meta" className="title-note">{continueCaption(world, t, locale)}</p>}
            {/* The boot did not open the newest world (game/worldBoot.js bootHeld): the title says why. */}
            {!world && held && (
              <p data-testid="title-held" className="title-note">{t(held.reason === 'stopped' ? 'menu.heldStopped' : 'menu.heldUnreadable', { name: worldName(held, locale) })}</p>
            )}
          </div>
          {!world && held?.reason === 'stopped' && <Line icon="replay" onClick={() => go({ world: held.id })} data-testid="title-held-retry">{t('menu.openAnyway')}</Line>}
          {world && <Line icon="seed" onClick={() => go({ fresh: true })} data-testid="title-new-world">{t('menu.newWorld')}</Line>}
          {!visiting() && <Line icon="heart" onClick={() => onOpen('friends')} data-testid="title-friends">{t('menu.friends')}</Line>}
          <Line icon="globe" onClick={() => onOpen('worlds')} data-testid="title-worlds">{t('menu.worlds')}</Line>
          <Line icon="settings" onClick={() => onOpen('settings')} data-testid="title-settings">{t('ui.settings')}</Line>
          {notice && <p role="alert" data-testid="title-notice" className="title-note">{t(notice)}</p>}
        </m.nav>
      </div>
      <div className="title-corner">
        {!built && <span className="title-waking" role="status">{t('world.generating')}</span>}
        <LocaleToggle />
      </div>
    </m.div>
  );
}
