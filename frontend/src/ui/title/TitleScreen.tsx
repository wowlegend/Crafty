// The title: the wordmark and a short list over the meadow (TitleBackdrop.tsx), while the player's own world is built and
// drawn under it. Pressing the first line plays: the picture lets go and the camera comes down from render/titleView.js's
// arc over their world to the player's eyes.
import { Suspense, useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import { usePresence } from 'framer-motion';
import { hasOpenWorlds } from '../../net/invited.ts';
import { Button, Icon } from '../primitives/index.ts';
import type { TitleIcon } from '../primitives/Icon.tsx';
import { LocaleToggle } from '../LocaleToggle.tsx';
import { useT } from '../../i18n/i18n.ts';
import type { GameState } from '../../store/gameState.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { lastPlayedText } from '../lastPlayed.ts';
import { worldName } from '../worldName.ts';
import { childAt, chooseHero, HEROES, useOwnHero } from '../../game/heroes.ts';
import { goToWorld } from '../../game/worldSwitch.ts';
import { net } from '../../net/role.ts';
import { company } from '../../net/company.ts';
import { recoverFromContextLoss } from '../../game/contextRecovery.ts';
import { sessionStore } from '../../game/worldSwitch.ts';
import { reloadPage } from '../../game/pageReload.ts';
import { useIdle } from '../../render/useIdle.ts';
import { Wordmark } from './Wordmark.tsx';
import { TitleBackdrop } from './TitleBackdrop.tsx';
import { fromIcon } from '../../input/fullScreen.ts';
import { FullScreenButton } from '../FullScreenButton.tsx';
import { homeSaid, homeWord } from '../keepWorlds.ts';
import { HomeScreenOffer, InsideAppOffer } from '../panels/lazyPanels.ts';
import { insideApp } from '../../input/insideApp.ts';

/** How long it takes to go (theme/firelight.css title-out). */
const GOES_MS = 450;

/** The line under Continue: the world's name, its level, and when it was last saved in play. */
function continueCaption(world: NonNullable<GameState['continueWorld']>, t: ReturnType<typeof useT>, locale: string) {
  const parts = [worldName(world, locale), t('menu.level', { n: world.level })];
  const when = lastPlayedText(world.savedAt, Date.now(), locale);
  if (when) parts.push(t('menu.lastPlayed', { when }));
  return parts.filter(Boolean).join(' · ');
}

/** Leave for another world, or say why the browser would not. */
const go = (note: Parameters<typeof goToWorld>[0]) => { const refused = goToWorld(note); if (refused) useGameStore.setState({ titleNotice: refused }); };

const HELD = { stopped: 'menu.heldStopped', unreadable: 'menu.heldUnreadable', newer: 'menu.heldNewer' } as const;

const LITTLE = HEROES.findIndex((h) => h.child);

/** The page shows a friend's world. */
const visiting = () => !!net.save;

const Line = ({ icon, children, ...props }: ComponentProps<'button'> & { icon: TitleIcon }) => (
  <button type="button" className="title-line" {...props}><Icon name={icon} size={22} className="flex-none" /><span>{children}</span></button>
);

/** How long a browser is given to bring its graphics back before the title reloads the page, and the note that it has. */
const RESTORE_WAIT_MS = 4000;
const RECOVERED = 'crafty_title_recovered';
const recover = () => recoverFromContextLoss({ getState: useGameStore.getState, storage: sessionStore(), reload: reloadPage });

export function TitleScreen({ onPlay, onOpen }: { onPlay: () => void; onOpen: (panel: 'friends' | 'worlds' | 'settings' | 'homeScreen') => void }) {
  const t = useT();
  const locale = useGameStore((s) => s.locale), little = useOwnHero((s) => childAt(s.hero));
  const world = useGameStore((s) => s.continueWorld);
  const held = useGameStore((s) => s.bootHeld), vigil = useGameStore((s) => s.vigil);
  const Tonight = useGameStore((s) => (s.continueWorld && !s.vigil ? s.lordViews?.AtTitle : null)), Road = useGameStore((s) => (s.continueWorld && !s.vigil ? s.missionViews?.AtTitle : null));
  const notice = useGameStore((s) => s.titleNotice), way = useGameStore((s) => s.titleWay);
  const built = useGameStore((s) => s.isSpawnChunkLoaded), drawn = useGameStore((s) => s.worldDrawn);
  // Graphics lost behind the title (a phone short of memory): there is no game to lose, so the page recovers by itself when
  // the browser has not. Once a tab, or a phone that loses it every time would loop.
  // While the game is getting its graphics back by itself (game/contextRecovery.ts onDeviceLost) there is nothing to do.
  const lost = useGameStore((s) => s.graphicsLost && !s.graphicsReturning);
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

  const rests = useIdle(true, 30_000);
  // Said once, and not to somebody who has just opened the game for the first time: they have seen nothing of it to want a screen for.
  // An icon keeps the address it was made at: from another of the game's, the way to its own comes first.
  const [inside] = useState(insideApp);
  const [offers] = useState(() => !inside && !!world && !window.__home && homeWord() !== null);
  const play = () => { if (lost) { recover(); return; } if (offers) homeSaid(); onPlay(); };

  const visit = visiting() ? company.visit : null;
  const list = useRef<HTMLElement>(null!);
  const onKeyDown = useCallback((e: KeyboardEvent) => {
    const step = ({ ArrowDown: 1, ArrowUp: -1 } as Record<string, number | undefined>)[e.key];
    if (!step || useGameStore.getState().panelCovering) return; // a page over the title has the arrows, to scroll and to turn its dials
    e.preventDefault();
    const items = [...list.current.querySelectorAll('button')];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    items[at < 0 ? 0 : (at + step + items.length) % items.length].focus();
  }, []);
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onKeyDown]);

  // Going, it takes no press: a thumb put down on it to walk as it fades was held by the line under it, and the lift opened that line's page.
  const [here, gone] = usePresence();
  useEffect(() => {
    if (here) return undefined;
    const id = setTimeout(gone, GOES_MS);
    return () => clearTimeout(id);
  }, [here, gone]);
  return (
    <div className={rests ? 'title title-rests' : 'title'} data-goes={!here || undefined} data-testid="title-screen">
      <TitleBackdrop alive={built && drawn} />
      <div className="title-shade" />
      <div className="title-stage">
        <div className="title-mark">
          <Wordmark className="w-full" />
          <p data-testid="title-tagline" className="title-tagline">{t('menu.tagline')}</p>
        </div>
        <nav ref={list} aria-label={t('a11y.titleMenu')} className="title-list">
          <div>
            <Button variant="primary" size={null} onClick={play} className="title-play" data-testid={world ? 'title-continue' : 'title-start'}>
              {vigil ? t('menu.hold') : visit ? (visit.to ? t('coop.title.go', { name: visit.to }) : t('coop.world.go')) : world ? t('menu.continue') : t('menu.start')}
            </Button>
            {world && <p data-testid="title-continue-meta" className="title-note">{vigil ? t('menu.hold.meta', { n: vigil.held, best: vigil.best }) : visit ? t('coop.title.you', { me: visit.as, n: world.level }) : continueCaption(world, t, locale)}</p>}
            {Tonight && <Tonight />}
            {Road && <Road />}
            {/* The boot did not open the newest world (game/worldBoot.js bootHeld): the title says why. */}
            {!world && held && (
              <p data-testid="title-held" className="title-note">{t(HELD[held.reason], { name: worldName(held, locale) })}</p>
            )}
          </div>
          {!world && held && held.reason !== 'unreadable' && <Line icon="replay" onClick={() => go({ world: held.id })} data-testid="title-held-retry">{t(held.reason === 'newer' ? 'noCard.again' : 'menu.openAnyway')}</Line>}
          {world && !visit && <Line icon="seed" onClick={() => go({ fresh: true })} data-testid="title-new-world">{t('menu.newWorld')}</Line>}
          {/* Who hands the game to a child of four never opens the bag to find the hero whom nothing can hurt. */}
          {!world && !vigil && !visiting() && !little && <Line icon="paw" onClick={() => { chooseHero(LITTLE); play(); }} data-testid="title-little">{t('menu.little')}</Line>}
          {!vigil && !visiting() && <Line icon="moon" onClick={() => { location.search = 'hold=friends'; }} data-testid="title-hold">{t('menu.hold.friends')}</Line>}
          {!visiting() && <Line icon="heart" onClick={() => onOpen('friends')} data-testid="title-friends">{t('menu.friends')}</Line>}
          {hasOpenWorlds && !visiting() && <Line icon="fire" onClick={() => { location.search = 'open'; }} data-testid="title-everyone">{t('menu.everyone')}</Line>}
          <Line icon="globe" onClick={() => onOpen('worlds')} data-testid="title-worlds">{t('menu.worlds')}</Line>
          <Line icon="settings" onClick={() => onOpen('settings')} data-testid="title-settings">{t('ui.settings')}</Line>
          {!world && fromIcon() && <Line icon="to-home" onClick={() => onOpen('worlds')} data-testid="title-bring">{t('menu.bring')}</Line>}
          {way && !visiting() && <Line icon="to-home" onClick={() => location.assign(way.href)} data-testid="title-move">{t(way.say, { to: way.to })}</Line>}
          {notice && <p role="alert" data-testid="title-notice" className="title-note">{t(notice)}</p>}
        </nav>
        {inside && !visiting() && <Suspense fallback={null}><InsideAppOffer inside={inside} /></Suspense>}
        {offers && <Suspense fallback={null}><HomeScreenOffer onOpen={() => onOpen('homeScreen')} /></Suspense>}
      </div>
      <div className="title-corner">
        {!(built && drawn) && <span className="title-waking" role="status">{t('world.generating')}</span>}
        <LocaleToggle />
        <FullScreenButton className="title-fill" />
      </div>
    </div>
  );
}
