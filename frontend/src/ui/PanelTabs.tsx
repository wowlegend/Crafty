import { useEffect, useRef } from 'react';
import { useT } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { PAGES, useBinds } from '../input/bindings.ts';
import { usePad } from '../input/pad.ts';
import { isTouchDevice } from '../input/touchDevice.ts';
import { Icon, Key } from './primitives/index.ts';
import { FullScreenButton } from './FullScreenButton.tsx';
import { MENU_TABS, openOnly, openTab } from './panelGroups.ts';

// The head of the menu: its tabs, the keys that step along them, and the way out. It stays up from one tab to the next, so
// turning a page never blinks. Before a game has begun only the settings can be open, and there is nothing to turn to.
export const PanelTabs = ({ onClose }: { onClose: () => void }) => {
  const t = useT(), pad = usePad(), binds = useBinds();
  const open = useGameStore((s) => openTab(null, s)), started = useGameStore((s) => s.gameStarted);
  const strip = useRef<HTMLDivElement>(null);
  // On a phone the strip is wider than the screen: the lit tab comes to its middle, and stays there when the phone is turned.
  useEffect(() => {
    const middle = () => {
      const box = strip.current, el = box?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (box && el && box.scrollWidth > box.clientWidth) box.scrollLeft = el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2;
    };
    middle();
    window.addEventListener('resize', middle);
    return () => window.removeEventListener('resize', middle);
  }, [open]);
  if (!open) return null;
  const tabs = started ? MENU_TABS : MENU_TABS.filter((tab) => tab.id === open);
  // Fingers have none, a controller held with a tablet has. A key the page is worked with turns none (input/InputManager.tsx).
  const turns = (deed: string) => tabs.length > 1 && (!!pad || (!isTouchDevice() && !PAGES.test(binds[deed] ?? deed)));
  return <>
    <div className="menu-frame" aria-hidden />
    <div className="menu-head" data-testid="panel-tabs">
      {turns('KeyQ') && <Key aria-hidden pad="l1">Q</Key>}
      <div ref={strip} role="tablist" className="menu-strip">
        {tabs.map((tab) => (
          <button key={tab.id} type="button" role="tab" aria-selected={tab.id === open} aria-label={t(tab.labelKey)} data-testid={`panel-tab-${tab.id}`}
            onClick={() => openOnly(tab.flag)} className="menu-tab">
            <Icon name={tab.icon} size={22} /><span>{t(tab.labelKey)}</span>
          </button>
        ))}
      </div>
      {turns('KeyE') && <Key aria-hidden pad="r1">E</Key>}
      <FullScreenButton className="menu-fill" />
      <button type="button" className="menu-close" aria-label={t('ui.close')} data-testid="menu-close" onClick={onClose}>
        <Icon name="close" size={20} />
      </button>
    </div>
  </>;
};
