import { useEffect, useRef } from 'react';
import { useT } from '../i18n/i18n.js';
import { isTouchDevice } from '../input/touchDevice';
import { Icon, Key } from './primitives/index.js';
import { MENU_TABS, openTab } from './panelGroups.js';

// The head of the menu: its tabs, the keys that step along them, and the way out. It stays up from one tab to the next, so
// turning a page never blinks. Before a game has begun only the settings can be open, and there is nothing to turn to.
export const PanelTabs = ({ flags, onSelect, onClose }) => {
  const t = useT();
  const open = openTab(null, flags);
  const strip = useRef(null);
  // On a phone the strip is wider than the screen: the lit tab comes to its middle, and stays there when the phone is turned.
  useEffect(() => {
    const middle = () => {
      const el = strip.current?.querySelector('[aria-selected="true"]');
      if (el && strip.current.scrollWidth > strip.current.clientWidth) strip.current.scrollLeft = el.offsetLeft - (strip.current.clientWidth - el.offsetWidth) / 2;
    };
    middle();
    window.addEventListener('resize', middle);
    return () => window.removeEventListener('resize', middle);
  }, [open]);
  if (!open) return null;
  const tabs = flags.gameStarted === false ? MENU_TABS.filter((tab) => tab.id === open) : MENU_TABS;
  const keys = tabs.length > 1 && !isTouchDevice();
  return (
    <div className="menu-head" data-testid="panel-tabs">
      {keys && <Key aria-hidden pad="l1">Q</Key>}
      <div ref={strip} role="tablist" className="menu-strip">
        {tabs.map((tab) => (
          <button key={tab.id} type="button" role="tab" aria-selected={tab.id === open} aria-label={t(tab.labelKey)} data-testid={`panel-tab-${tab.id}`}
            onClick={() => onSelect(tab.flag)} className="menu-tab">
            <Icon name={tab.icon} size={22} /><span>{t(tab.labelKey)}</span>
          </button>
        ))}
      </div>
      {keys && <Key aria-hidden pad="r1">E</Key>}
      <button type="button" className="menu-close" aria-label={t('ui.close')} data-testid="menu-close" onClick={onClose}>
        <Icon name="close" size={20} />
      </button>
    </div>
  );
};
