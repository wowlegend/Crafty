import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { useT } from '../i18n/i18n.ts';
import { BRAND } from '../theme/brand.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { reloadPage } from '../game/pageReload.ts';
import { settleBoot } from '../game/worldBoot.ts';
import { listWorlds } from '../game/worldSaves.ts';
import { sessionStore } from '../game/worldSwitch.ts';
import { NoDevice } from '../render/pageDevice.ts';
import { cardAgain } from '../render/rendererBackend.ts';
import { isTouchDevice } from '../input/touchDevice.ts';
import { filmFiles } from '../night/recorded/recorded.ts';
import { Button, Icon } from './primitives/index.ts';
import { isAnyPanelOpen } from './panelState.ts';
import { Wordmark } from './title/Wordmark.tsx';
import { inChrome, openedAt, wayToDraw } from './wayToDraw.ts';
import { count } from '../utils/counts.ts';

const ASK_MS = 4000, BACK_KEY = 'crafty.cardBack', ONCE_IN_MS = 120_000;
/** While the page stands without a card: the browser is asked every few seconds, and once it has one the page opens anew by itself. Once in two minutes, so that a
 *  card that goes as often as it comes does not turn the page round and round. */
async function waitForCard(gone: () => boolean) {
  for (; !gone(); await new Promise((done) => { setTimeout(done, ASK_MS); })) {
    if (document.visibilityState === 'hidden' || !await cardAgain(navigator.gpu) || gone()) continue;
    const tab = sessionStore();
    if (!tab) return;
    if (Date.now() - Number(tab.getItem(BACK_KEY)) < ONCE_IN_MS) continue;
    tab.setItem(BACK_KEY, String(Date.now()));
    reloadPage();
    return;
  }
}

/** The game's own opening behind the word, over and over: whoever can't play here sees what they would. Who asked for less motion, or pays for what comes in, has the fire. */
function Film() {
  const [bad, setBad] = useState(0), el = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const film = el.current, less = matchMedia?.('(prefers-reduced-motion: reduce)').matches || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    const file = film && !less ? filmFiles(film)[bad] : undefined;
    if (!film || !file) return;
    film.muted = true;
    film.src = file;
    film.play()?.catch(() => {});
  }, [bad]);
  return <video ref={el} className="no-card-film" playsInline loop muted disableRemotePlayback tabIndex={-1} aria-hidden onError={() => setBad((n) => n + 1)} />;
}

/** The address that was opened, for a device that draws it: an invitation stays one. */
function ToAnother({ url }: { url: string }) {
  const t = useT(), [copied, setCopied] = useState(false);
  const send = async () => {
    try { if (isTouchDevice() && navigator.share) await navigator.share({ title: BRAND.name, url }); else { await navigator.clipboard.writeText(url); setCopied(true); } } catch { /* they closed the sheet */ }
  };
  return <Button size="lg" onClick={send} data-testid="no-card-send">{copied && <Icon name="check" size={20} />}{t(copied ? 'noCard.copied' : 'noCard.send')}</Button>;
}

/** Where the browser gives no graphics card to draw the world with (render/rendererBackend.ts): the game as it looks, and what would draw it here, over the title, whose Start leads
 *  nowhere. One that has WebGPU is new enough, and its graphics may be there again in a moment. The worlds played in this browser are in no other: their page is
 *  opened from here, and this stands aside for it. */
export function NoCard() {
  const t = useT(), aside = useGameStore(isAnyPanelOpen), played = listWorlds().length > 0;
  // No world was begun on this page, so none failed to start: without this the next page would hold back the one the player goes on with.
  useEffect(() => { count('nocard'); settleBoot(sessionStore(), useGameStore.getState()._bootAttempt); }, []);
  useEffect(() => {
    if (aside || typeof navigator.gpu?.requestAdapter !== 'function') return undefined;
    let gone = false;
    void waitForCard(() => gone);
    return () => { gone = true; };
  }, [aside]);
  if (aside) return null;
  const has = !!globalThis.navigator?.gpu, way = wayToDraw(), url = openedAt();
  const text = has ? t('noCard.nowText') : way === 'ios' ? t('noCard.ios') : way === 'chrome' ? t('noCard.inChrome') : t('noCard.text');
  return (
    <div role="alertdialog" aria-modal="true" aria-label={t(has ? 'noCard.nowTitle' : 'noCard.title')} data-testid="no-card" className="no-card standstill-first">
      <Film />
      <div className="no-card-word">
        <Wordmark className="no-card-name" />
        <p className="no-card-what">{t('noCard.what')}</p>
        <h2>{t(has ? 'noCard.nowTitle' : 'noCard.title')}</h2>
        <p>{text}</p>
        {played && <p>{t('noCard.worlds')}</p>}
        <div className="no-card-do">
          {has && <Button size="lg" onClick={() => reloadPage()}>{t('noCard.again')}</Button>}
          {!has && way === 'chrome' && <Button size="lg" onClick={() => location.assign(inChrome(url))} data-testid="no-card-chrome">{t('noCard.chrome')}</Button>}
          {!has && way !== 'chrome' && <ToAnother url={url} />}
          {!has && <Button size="lg" variant="ghost" onClick={() => reloadPage()}>{t('noCard.again')}</Button>}
          {played && <Button size="lg" variant="secondary" onClick={() => useGameStore.getState().setShowWorldManager(true)} data-testid="no-card-worlds">{t('noCard.take')}</Button>}
        </div>
      </div>
    </div>
  );
}

/** The world's scene, or the same word where its card went for good while it was being set up. */
export class OrNoCard extends Component<{ children?: ReactNode }, { error: unknown }> {
  override state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) { return { error }; }
  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (error instanceof NoDevice) return <NoCard />;
    throw error;
  }
}
