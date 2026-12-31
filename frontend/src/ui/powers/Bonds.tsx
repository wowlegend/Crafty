// Bonds.tsx: the five families in a ring with an arc between each two: the ten bonds, dim with what they still want, lit where they are awake. And beside it what the
// powers page says of them, of the runes with a price, and of the other way to fight that is kept.
import type { CSSProperties } from 'react';
import { useT, type Line } from '../../i18n/i18n.ts';
import { idleUnder } from '../../powers/book.ts';
import { BONDS, familiesOf, wants, type Bond } from '../../powers/bonds.ts';
import type { Curse } from '../../powers/curses.ts';
import { CURSE_TONE } from '../../powers/tones.ts';
import { curseGlyph } from '../../powers/stones/glyphs.ts';
import { Button, Drawn, Icon } from '../primitives/index.ts';
import { Heading } from '../menu/MenuPage.jsx';
import { FAMILIES, FAMILY_TONE, HEART_TONE, TO_WAKE, familyGlyph, heartGlyph, type Family, type HeartId } from './roster.ts';

/** What the page is told of all this; nothing where the bonds are off. */
export interface BondsView {
  counts: Record<Family, number>;
  awake: readonly Bond[];
  known: readonly Bond[];
  curses: readonly Curse[];
  /** The player stands where one can be laid down. */
  home: boolean;
  /** The way that would be taken up: its Heart, its bonds, and whether it was kept or has only just been put together. */
  aside: { heart: HeartId | null; bonds: readonly Bond[]; kept: boolean } | null;
}
export interface BondsActs { swap(): void; lay(c: Curse): void }

const tone = (c: string) => ({ '--tone': c }) as CSSProperties;
const RIM = 36;
const spot = (i: number, r = RIM) => { const a = ((i / FAMILIES.length) * 2 - 0.5) * Math.PI; return { x: 50 + r * Math.cos(a), y: 50 + r * Math.sin(a) }; };
/** From one family's mark to another's: neighbours over the outside, the others across the middle, each bowed a little so that no two lie on one line. */
function arc(b: Bond) {
  const [i, j] = familiesOf(b).map((f) => FAMILIES.indexOf(f)), p = spot(i), q = spot(j), near = Math.abs(i - j) === 1 || Math.abs(i - j) === FAMILIES.length - 1;
  const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, k = near ? 1.38 : 0.55;
  return `M${p.x.toFixed(1)} ${p.y.toFixed(1)}Q${(50 + (mx - 50) * k).toFixed(1)} ${(50 + (my - 50) * k).toFixed(1)} ${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
}

/** `on`: whether the bonds are what is looked at. */
export function BondStar({ view, looked, on, onLook }: { view: BondsView; looked: Bond | null; on: boolean; onLook: (b: Bond | null) => void }) {
  const t = useT();
  return <>
    {/* A phone on its side has no room for the star, and this stands there for it (theme/powers.css). */}
    <button type="button" className="lit-row cut element bond-way" data-testid="powers-bonds" aria-pressed={on} onClick={() => onLook(null)}><Marks b={view.awake[0] ?? BONDS[0]} /><b>{t('bonds.title')}</b></button>
    <div className="bond-star" role="group" aria-label={t('bonds.title')}>
      <svg viewBox="0 0 100 100" aria-hidden>
        <defs>{BONDS.map((b) => { const [f, g] = familiesOf(b), p = spot(FAMILIES.indexOf(f)), q = spot(FAMILIES.indexOf(g)); return <linearGradient key={b} id={`bond-${b}`} gradientUnits="userSpaceOnUse" x1={p.x} y1={p.y} x2={q.x} y2={q.y}><stop stopColor={FAMILY_TONE[f]} /><stop offset="1" stopColor={FAMILY_TONE[g]} /></linearGradient>; })}</defs>
        {BONDS.map((b) => {
          const missing = wants(b, view.counts).reduce((n, [, k]) => n + k, 0);
          return <path key={b} d={arc(b)} stroke={`url(#bond-${b})`} data-awake={missing === 0 || undefined} data-known={view.known.includes(b) || undefined} data-near={missing === 1 || undefined} data-looked={looked === b || undefined} data-testid={`bond-${b}`} onPointerDown={() => onLook(b)} />;
        })}
        {BONDS.map((b) => <path key={b} d={arc(b)} className="bond-touch" onClick={() => onLook(b)} />)}
      </svg>
      {FAMILIES.map((f, i) => {
        const p = spot(i, RIM + 1), n = view.counts[f];
        return <button key={f} type="button" className="bond-family" data-any={n > 0} data-woken={n >= TO_WAKE} style={{ ...tone(FAMILY_TONE[f]), left: `${p.x}%`, top: `${p.y}%` }} title={t(`family.${f}.what`)} aria-label={`${t(`family.${f}`)} ${n}`} onClick={() => onLook(null)}>
          <Drawn glyph={familyGlyph(f)} size={26} /><b>{n || ''}</b><small>{t(`family.${f}`)}</small>
        </button>;
      })}
    </div>
  </>;
}

const Marks = ({ b, size = 20 }: { b: Bond; size?: number }) => <span className="bond-marks">{familiesOf(b).map((f) => <Drawn key={f} glyph={familyGlyph(f)} size={size} style={{ color: FAMILY_TONE[f] }} />)}</span>;

function BondRow({ b, view, looked }: { b: Bond; view: BondsView; looked: boolean }) {
  const t = useT(), need = wants(b, view.counts), awake = view.awake.includes(b);
  return (
    <div className="rune-row bond-row" data-awake={awake || undefined} data-looked={looked || undefined} data-testid={`bond-row-${b}`} style={tone(FAMILY_TONE[familiesOf(b)[0]])} ref={(el) => { if (looked) el?.scrollIntoView?.({ block: 'nearest' }); }}>
      <Marks b={b} size={24} />
      <span className="rune-words"><b>{t(`bond.${b}`)}{awake && <Icon name="check" size={17} />}</b><span>{t(`bond.${b}.what`)}</span>
        <small>{idleUnder(view.curses, b) ? t('stones.idle', { what: t(`bond.${b}`) }) : awake ? t('bonds.awake') : need.map(([f, n]) => t('bonds.need', { n, family: t(`family.${f}`) })).join(' \u00B7 ')}</small></span>
    </div>
  );
}

/** The bonds, the nearest first; and over them the other way to fight and what is borne. */
export function BondList({ view, acts, looked }: { view: BondsView; acts: BondsActs; looked: Bond | null }) {
  const t = useT(), short = (b: Bond) => wants(b, view.counts).reduce((n, [, k]) => n + k, 0);
  const order = [...BONDS].sort((a, b) => (a === looked ? -1 : b === looked ? 1 : short(a) - short(b)));
  return (
    <>
      {view.aside && (
        <div className="other-way">
          <Heading>{t('sets.other')}</Heading>
          <p className="powers-say other-line">{view.aside.heart && <Drawn glyph={heartGlyph(view.aside.heart)} size={26} style={{ color: HEART_TONE[view.aside.heart] }} />}<Way {...view.aside} /></p>
          {!view.aside.kept && <p className="powers-say">{t('sets.made')}</p>}
          <Button data-testid="swap-runes" onClick={acts.swap}>{t('sets.swap')}</Button>
        </div>
      )}
      {view.curses.length > 0 && <Heading>{t('curse.title')}</Heading>}
      {view.curses.map((c) => (
        <div key={c} className="rune-row" style={tone(CURSE_TONE)} data-testid={`curse-${c}`}>
          <span className="rune-art"><Drawn glyph={curseGlyph(c)} size={40} /></span>
          <span className="rune-words"><b>{t(`curse.${c}`)}</b><span>{t(`curse.${c}.what`)}</span>
            {view.home ? <Button variant="ghost" data-testid={`lay-${c}`} onClick={() => acts.lay(c)}>{t('curse.lay')}</Button> : null}<small>{view.home ? t('curse.lay.what') : t('curse.far')}</small></span>
        </div>
      ))}
      <Heading note={t('bonds.found', { n: view.known.length, all: BONDS.length })}>{t('bonds.title')}</Heading>
      <p className="powers-say">{t('bonds.how')} {t('bonds.third')}</p>
      {order.map((b) => <BondRow key={b} b={b} view={view} looked={b === looked} />)}
    </>
  );
}

/** A whole way of fighting in one line: its Heart, and what its families do together. */
export function Way({ heart, bonds }: { heart: HeartId | null; bonds: readonly Bond[] }) {
  const t = useT(), says = [...(heart ? [t(`heart.${heart}`)] : []), ...bonds.map((b) => t(`bond.${b}` as Line))];
  return <span>{bonds.length ? says.join(' \u00B7 ') : `${says[0] ?? ''} \u00B7 ${t('sets.plain')}`}</span>;
}
