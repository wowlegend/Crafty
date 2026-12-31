// What the README wears of the game's own interface, alone on glass, for media-art.mjs to photograph: the burning wordmark with its
// line, and the button that plays.
//   npx vite --port 4242, then http://localhost:4242/scripts/visual/readme.html?part=mark|play
import { createRoot } from 'react-dom/client';
import '../../src/theme/firelight.css';
import '../../src/index.css';
import '../../src/theme/fonts.css';
import { applyThemeVars } from '../../src/theme/cssVars.js';
import { t } from '../../src/i18n/i18n.js';
import { Button } from '../../src/ui/primitives/index.js';
import { Wordmark } from '../../src/ui/title/Wordmark.tsx';

applyThemeVars();
document.documentElement.style.background = 'none'; // the page's own dark would be photographed as a box round the letters
const q = new URLSearchParams(location.search), wide = Number(q.get('w') ?? 560);

const PARTS = {
  mark: () => (
    <div style={{ width: wide, padding: `${wide * 0.3}px 40px 24px` }}>
      <div style={{ width: '74%', marginInline: q.has('mid') ? 'auto' : 0 }}><Wordmark className="w-full" /></div>
      <p style={{ margin: `${wide * -0.004}px 0 0 ${q.has('mid') ? 0 : wide * 0.034}px`, textAlign: q.has('mid') ? 'center' : 'left', font: `500 ${wide * 0.046}px 'Alegreya Sans'`, color: '#F4EEE2', textShadow: '0 1px 2px rgb(4 10 14 / .8), 0 2px 14px rgb(4 10 14 / .7)' }}>{t('menu.tagline')}</p>
    </div>
  ),
  play: () => <div style={{ padding: 12, display: 'inline-block' }}><Button variant="primary" size="lg">{'Play in your browser'}</Button></div>,
};
createRoot(document.getElementById('root')!).render(<div id="part" style={{ display: 'inline-block' }}>{q.get('part') === 'play' ? PARTS.play() : PARTS.mark()}</div>);
