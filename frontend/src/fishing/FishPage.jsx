// FishPage.jsx: the player's catches, as the Journal's Creatures tab shows them (ui/FieldGuidePanel.jsx): every fish there
// is, a shadow until it is caught, and then its longest and how many. The shadow says where to look. Two parts, for the page's
// two columns: every fish, and the one looked at.
import React from 'react';
import { useT } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore';
import { mergeStrings } from '../night/nightStrings.js';
import { Panel, RarityPips, Slot } from '../ui/primitives/index.ts';
import { FISH, TIDEWYRM } from './fish.js';
import { fullness } from './fishModel.js';
import { FISHING_STRINGS } from './strings.js';

mergeStrings(FISHING_STRINGS);

const WYRM = { ...TIDEWYRM, deep: 9, body: { high: 0.2, thick: 0.2, tail: 0.18, fin: 0.12, back: '#0E5E6B', side: '#1FA39A', belly: '#F3E3B4', mark: '#FF7A2A', marks: 'bars' } };
const ALL = Object.freeze([...FISH, WYRM]);
const SHADOW = 'rgb(var(--ui-line))';

/** Its side, drawn from the numbers its model is built from. */
function Portrait({ fish, shadow, width }) {
  const b = fish.body, N = 22, L = 78, X = 6, Y = 32;
  const half = (u) => fullness(u, b.thick) * b.high * 50;
  const edge = (from, to, s, k = 1) => Array.from({ length: N + 1 }, (_, i) => { const u = from + ((to - from) * i) / N; return `${(X + u * L).toFixed(1)},${(Y - s * k * half(u)).toFixed(1)}`; });
  const ink = (c) => (shadow ? SHADOW : c);
  const tail = b.tail * 46, end = X + L - 3;
  const bars = b.marks === 'bars' ? [0.34, 0.5, 0.66, 0.8] : [], spots = b.marks === 'spots' ? [[0.32, 0.4], [0.46, 0.1], [0.55, 0.5], [0.68, 0.15], [0.4, -0.1]] : [];
  return (
    <svg viewBox="0 0 106 64" width={width} aria-hidden="true" className={shadow ? 'opacity-60' : undefined}>
      <polygon points={`${end},${Y} ${end + 20},${Y - tail} ${end + 14},${Y} ${end + 20},${Y + tail}`} fill={ink(b.back)} />
      <polygon points={`${X + L * 0.36},${Y - half(0.36) * 0.9} ${X + L * 0.6},${Y - half(0.55) - b.fin * 50} ${X + L * 0.68},${Y - half(0.68) * 0.9}`} fill={ink(b.mark)} />
      <polygon points={[...edge(0, 1, 1), ...edge(1, 0, -1)].join(' ')} fill={ink(b.side)} />
      <polygon points={[...edge(0, 1, 1), ...edge(1, 0, 1, 0.35)].join(' ')} fill={ink(b.back)} />
      <polygon points={[...edge(0, 1, -1), ...edge(1, 0, -1, 0.45)].join(' ')} fill={ink(b.belly)} />
      {!shadow && bars.map((u) => <line key={u} x1={X + u * L} x2={X + u * L - 2} y1={Y - half(u) * 0.9} y2={Y + half(u) * 0.3} stroke={b.mark} strokeWidth="3" />)}
      {!shadow && spots.map(([u, v]) => <circle key={u} cx={X + u * L} cy={Y - half(u) * v} r="1.9" fill={b.mark} />)}
      <polygon points={`${X + L * 0.34},${Y + half(0.34) * 0.3} ${X + L * 0.5},${Y + half(0.4) * 0.9} ${X + L * 0.38},${Y + half(0.38) * 0.7}`} fill={ink(b.mark)} />
      <circle cx={X + L * 0.13} cy={Y - half(0.13) * 0.25} r="3" fill={shadow ? SHADOW : '#FFFFFF'} />
      {!shadow && <circle cx={X + L * 0.125} cy={Y - half(0.13) * 0.25} r="1.7" fill="#14161C" />}
    </svg>
  );
}

/** Where and when it bites, in one line. */
const haunt = (f, t) => [
  t(f.fresh ? 'fish.in.river' : f.deep > 5 ? 'fish.in.deep' : f.deep ? 'fish.in.off' : 'fish.in.any'),
  f.night ? t('fish.at.night') : f.day ? t('fish.at.day') : f.storm ? t('fish.at.storm') : null,
].filter(Boolean).join(' \u00B7 ');

/** The fish the page opens on, and the one picked after that. */
const looked = (book, picked) => ALL.find((f) => f.id === picked) ?? ALL.find((f) => book[f.id]) ?? ALL[0];

export function FishGrid({ picked, onPick }) {
  const t = useT();
  const book = useGameStore((s) => s.fishBook);
  const now = looked(book, picked);
  return (
    <div className="guide-grid fish-grid">
      {ALL.map((f) => {
        const caught = book[f.id];
        return (
          <button key={f.id} type="button" className="bag-item guide-card" data-testid={`fish-card-${f.id}`} data-state={caught ? 'bound' : 'unseen'}
            aria-label={caught ? t(`fish.${f.id}`) : t('fish.none')} aria-pressed={f.id === now.id} onClick={() => onPick(f.id)}>
            <Slot selected={f.id === now.id}><Portrait fish={f} shadow={!caught} width={92} /></Slot>
            <span className="build-name">{caught ? t(`fish.${f.id}`) : '?'}</span>
          </button>
        );
      })}
    </div>
  );
}

export const FishCount = () => {
  const t = useT();
  const book = useGameStore((s) => s.fishBook);
  return <span className="menu-key" data-testid="fish-count">{t('fish.count', { n: ALL.filter((f) => book[f.id]).length, total: ALL.length })}</span>;
};

export function FishLook({ picked }) {
  const t = useT();
  const book = useGameStore((s) => s.fishBook);
  const now = looked(book, picked);
  const caught = book[now.id];
  return (
    <Panel variant="base" className="look creature-look" data-testid="fish-detail">
      <div className={`look-art ${caught ? `text-rarity-${now.rarity}` : 'text-text-muted'}`}><Portrait fish={now} shadow={!caught} width={200} /></div>
      <div className="look-name">{caught ? t(`fish.${now.id}`) : '?'}</div>
      {caught && <RarityPips rarity={now.rarity} />}
      <p className="look-text">{caught ? t('fish.best', { cm: caught.best, n: caught.n }) : t('fish.none')}</p>
      <p className="look-text text-text-muted">{haunt(now, t)}</p>
    </Panel>
  );
}
