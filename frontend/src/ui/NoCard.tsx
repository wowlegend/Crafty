import { Component, useEffect, type ReactNode } from 'react';
import { useT } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { reloadPage } from '../game/pageReload.ts';
import { settleBoot } from '../game/worldBoot.ts';
import { listWorlds } from '../game/worldSaves.ts';
import { sessionStore } from '../game/worldSwitch.ts';
import { NoDevice } from '../render/pageDevice.ts';
import { Button } from './primitives/index.ts';
import { isAnyPanelOpen } from './panelState.ts';
import { Standstill } from './Standstill.tsx';

const ASK_MS = 4000, BACK_KEY = 'crafty.cardBack', ONCE_IN_MS = 120_000;
/** While the page stands without a card: the browser is asked every few seconds, and once it has one the page opens anew by itself. Once in two minutes, so that a
 *  card that goes as often as it comes does not turn the page round and round. */
async function waitForCard(gone: () => boolean) {
  while (!gone()) {
    await new Promise((done) => { setTimeout(done, ASK_MS); });
    if (gone() || document.visibilityState === 'hidden') continue;
    const card = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
    if (!card || card.info?.isFallbackAdapter || gone()) continue;
    const tab = sessionStore();
    if (!tab || Date.now() - Number(tab.getItem(BACK_KEY)) < ONCE_IN_MS) return;
    tab.setItem(BACK_KEY, String(Date.now()));
    reloadPage();
    return;
  }
}

/** Where the browser gives no graphics card to draw the world with (render/rendererBackend.ts): what would, over the title, whose Start leads nowhere here. One that
 *  has WebGPU is new enough, and its graphics may be there again in a moment. The worlds played in this browser are in no other: their page is opened from here,
 *  and this stands aside for it. */
export function NoCard() {
  const t = useT(), aside = useGameStore(isAnyPanelOpen), played = listWorlds().length > 0;
  // No world was begun on this page, so none failed to start: without this the next page would hold back the one the player goes on with.
  useEffect(() => { settleBoot(sessionStore(), useGameStore.getState()._bootAttempt); }, []);
  useEffect(() => {
    if (aside || typeof navigator.gpu?.requestAdapter !== 'function') return undefined;
    let gone = false;
    void waitForCard(() => gone);
    return () => { gone = true; };
  }, [aside]);
  if (aside) return null;
  const [title, text] = globalThis.navigator?.gpu ? [t('noCard.nowTitle'), t('noCard.nowText')] : [t('noCard.title'), t('noCard.text')];
  return (
    <Standstill solid first role="alertdialog" testId="no-card" title={title} text={text}>
      {played && <p>{t('noCard.worlds')}</p>}
      <div className="flex flex-wrap justify-center gap-x-4">
        <Button size="lg" onClick={() => reloadPage()}>{t('noCard.again')}</Button>
        {played && <Button size="lg" variant="secondary" onClick={() => useGameStore.getState().setShowWorldManager(true)} data-testid="no-card-worlds">{t('noCard.take')}</Button>}
      </div>
    </Standstill>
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
