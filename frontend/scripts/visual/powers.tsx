// The powers page alone, over a painted day, with a player to look at: no world, no renderer, up in a second.
//   npx vite --port 4242, then http://localhost:4242/scripts/visual/powers.html?at=early|late|choice|pad|pad-pick|pad-full|view&zh
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/theme/hud.css';
import '../../src/theme/menu.css';
import '../../src/theme/pages.css';
import '../../src/theme/counters.css';
import '../../src/theme/firelight.css';
import '../../src/index.css';
import '../../src/theme/fonts.css';
import '../../src/theme/cjkFonts.css';
import { applyThemeVars } from '../../src/theme/cssVars.js';
import { useGameStore } from '../../src/store/useGameStore';
import { mergeStrings } from '../../src/night/nightStrings.js';
import { MENU_STRINGS } from '../../src/i18n/menuStrings.js';
import { HeartPage, RuneChoice } from '../../src/ui/powers/HeartPage.tsx';
import { PanelTabs } from '../../src/ui/PanelTabs.jsx';
import { FightPad } from '../../src/ui/touch/FightPadView.tsx';
import { ViewRow, viewIcon } from '../../src/ui/viewChoice.tsx';
import type { View } from '../../src/fight/viewPick.ts';
import { Icon } from '../../src/ui/primitives/index.js';
import { TOP_CLUSTER } from '../../src/ui/thumbCluster.js';
import type { PowersView } from '../../src/ui/powers/roster.ts';

applyThemeVars();
mergeStrings(MENU_STRINGS);
const q = new URLSearchParams(location.search), at = q.get('at') ?? 'late';
useGameStore.setState({ locale: q.has('zh') ? 'zh-CN' : 'en' });

const el = (n: number) => ({ fire: { open: true, level: 1 }, frost: { open: n > 1, level: 2 }, storm: { open: n > 2, level: 3 }, void: { open: n > 4, level: 5 } });
const place = (level: number, now: number, rune: PowersView['places']['blow']['rune'] = null) => ({ open: now >= level, level, rune });
const EARLY: PowersView = { elements: el(3), owned: { 'steel-spell': 1, 'weave-spell': 1 }, heart: 'beast', hearts: ['beast'],
  places: { blow: place(5, 3), heavy: place(3, 3), spell: place(2, 3, 'steel-spell'), great: place(7, 3), dodge: place(4, 3), guard: place(6, 3), kill: place(8, 3) } };
const LATE: PowersView = { elements: el(9), heart: 'blade', hearts: ['beast', 'blade', 'dragon'],
  owned: { 'steel-blow': 2, 'wild-blow': 1, 'many-blow': 1, 'pull-heavy': 1, 'steel-heavy': 1, 'weave-spell': 3, 'steel-great': 1, 'wild-dodge': 1, 'pull-guard': 1, 'many-kill': 1 },
  places: { blow: place(5, 9, 'steel-blow'), heavy: place(3, 9, 'steel-heavy'), spell: place(2, 9, 'weave-spell'), great: place(7, 9, 'steel-great'), dodge: place(4, 9, 'wild-dodge'), guard: place(6, 9, 'pull-guard'), kill: place(8, 9) } };

function Look() {
  const [view, setView] = useState(at === 'early' ? EARLY : LATE);
  return (
    <>
      <div className="menu-frame" />
      <PanelTabs flags={{ showSpellUpgrades: true, gameStarted: true }} onSelect={() => {}} onClose={() => {}} />
      <HeartPage view={view} onClose={() => {}} acts={{
        wear: (p, rune) => setView((v) => ({ ...v, places: { ...v.places, [p]: { ...v.places[p], rune } } })), wake: (heart) => setView((v) => ({ ...v, heart })) }} />
      {at === 'choice' && <RuneChoice offer={['pull-heavy', 'steel-heavy', 'wild-heavy']} owned={{ 'steel-heavy': 1 }} onTake={() => {}} />}
    </>
  );
}
const Pad = () => (
  <div data-testid="powers-page" style={{ position: 'fixed', inset: 0, background: 'linear-gradient(180deg, #7fb2e0, #b9d2e0 45%, #7ea653 46%, #3f6a2a)' }}><div className="stick" style={{ position: 'fixed', left: '7%', bottom: '13%', width: 148, height: 148 }}><div className="stick-knob" style={{ transform: 'translate(-50%, -50%)' }} /></div>
    {at === 'pad' ? <FightPad fight={false} use="talk" element="frost" open={['fire', 'frost', 'storm']} hook />
      : at === 'pad-pick' ? <FightPad fight element="storm" open={['fire', 'frost', 'storm']} picking held="power" charge={0.65} hook />
        : <FightPad fight element="fire" open={['fire', 'frost', 'storm', 'void']} awaken finish held="guard" hook />}
  </div>
);
const Views = () => {
  const [view, pick] = useState<View>('behind');
  return (
    <div data-testid="powers-page" className="menu-scroll settings-dials" style={{ position: 'fixed', inset: 0, padding: '80px 24px', background: '#123' }}>
      <ViewRow view={view} onPick={pick} />
      <div className="fp" style={{ ...TOP_CLUSTER.view, position: 'fixed' }}><Icon name={viewIcon(view)} size={26} /></div>
    </div>
  );
};
createRoot(document.getElementById('root')!).render(at === 'view' ? <Views /> : at.startsWith('pad') ? <Pad /> : <Look />);
