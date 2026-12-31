// The powers page: the Heart in the middle, a rune for each of the seven things you do round it, the four elements at the side,
// and beside them whatever is looked at. Pressing a rune in the list puts it in: there is nothing to confirm and nothing to pay.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useT } from '../../i18n/i18n.js';
import { mergeStrings } from '../../night/nightStrings.js';
import { POWER_STRINGS } from '../../i18n/powerStrings.ts';
import { BOND_STRINGS } from '../../i18n/bondStrings.ts';
import type { Bond } from '../../powers/bonds.ts';
import { isCurse } from '../../powers/curses.ts';
import type { Choice, Stir } from '../../powers/book.ts';
import { CURSE_TONE } from '../../powers/tones.ts';
import { curseGlyph } from '../../powers/stones/glyphs.ts';
import { BondList, BondStar, type BondsActs, type BondsView } from './Bonds.tsx';
import { takeDigits } from '../../input/bindings.ts';
import { ownPress } from '../../input/ownPress.ts';
import { usePad } from '../../input/pad.ts';
import { isTouchDevice } from '../../input/touchDevice';
import { Button, Drawn, Icon, Key } from '../primitives/index.ts';
import { MenuPage, Heading } from '../menu/MenuPage.jsx';
import { ELEMENTS, ELEMENT_LOOK, FAMILIES, FAMILY_TONE, HEARTS, HEART_OF, HEART_TONE, PLACES, TIERS, TO_WAKE, familyGlyph, familyOf, heartGlyph, idleNames, runeGlyph, runeId, worn,
  type ElementId, type Family, type HeartId, type Place, type PowersActs, type PowersView } from './roster.ts';

import '../../theme/powers.css'; // after the boot's own sheets, in the page's chunk

mergeStrings(POWER_STRINGS);
mergeStrings(BOND_STRINGS);

type Looked = { kind: 'place'; id: Place } | { kind: 'heart' } | { kind: 'element'; id: ElementId } | { kind: 'bond'; id: Bond | null };
type T = ReturnType<typeof useT>;

const tone = (c: string) => ({ '--tone': c }) as CSSProperties;
/** Where a place stands on the wheel, in hundredths: the blow at the top, on round the way a clock goes. */
const spot = (i: number, r: number) => { const a = ((i / PLACES.length) * 2 - 0.5) * Math.PI; return { x: 50 + r * Math.cos(a), y: 50 + r * Math.sin(a) }; };
const RIM = 38, CORE = 14, SOCKET = 8.4;

export const Tier = ({ n }: { n: number }) => <span className="rune-tier" aria-hidden>{Array.from({ length: TIERS }, (_, i) => <i key={i} data-on={i < n} />)}</span>;

function Wheel({ view, looked, onLook, t }: { view: PowersView; looked: Looked; onLook: (l: Looked) => void; t: T }) {
  const n = worn(view);
  const heartTone = view.heart ? HEART_TONE[view.heart] : 'rgb(var(--ui-text-muted))';
  return (
    <div className="wheel" style={tone(heartTone)}>
      <svg viewBox="0 0 100 100" className="wheel-lines" aria-hidden>
        <circle cx="50" cy="50" r={RIM} />
        {PLACES.map((p, i) => {
          const rune = view.places[p].rune, a = spot(i, CORE), b = spot(i, RIM - SOCKET);
          return <line key={p} x1={a.x} y1={a.y} x2={b.x} y2={b.y} data-lit={!!rune} data-woken={!!rune && n[familyOf(rune)] >= TO_WAKE} style={rune ? { stroke: FAMILY_TONE[familyOf(rune)] } : undefined} />;
        })}
      </svg>
      <button type="button" className="heart" data-testid="powers-heart" aria-pressed={looked.kind === 'heart'} aria-label={view.heart ? t(`heart.${view.heart}`) : t('powers.heart')} onClick={() => onLook({ kind: 'heart' })}>
        {view.heart ? <Drawn glyph={heartGlyph(view.heart)} size={112} /> : <Icon name="health" size={92} />}
        <b>{view.heart ? t(`heart.${view.heart}`) : t('powers.empty')}</b>
      </button>
      {PLACES.map((p, i) => {
        const { rune, open, level } = view.places[p], at = spot(i, RIM);
        return (
          <button key={p} type="button" className="socket" data-testid={`powers-place-${p}`} data-state={rune ? 'worn' : open ? 'empty' : 'shut'} aria-pressed={looked.kind === 'place' && looked.id === p}
            style={{ left: `${at.x}%`, top: `${at.y}%`, ...(rune && tone(FAMILY_TONE[familyOf(rune)])) }} onClick={() => onLook({ kind: 'place', id: p })}>
            <span className="socket-stone">{rune ? <Drawn glyph={runeGlyph(rune)} size={44} /> : <Icon name={open ? 'plus' : 'lock'} size={open ? 22 : 24} />}</span>
            {rune && <Tier n={view.owned[rune] ?? 1} />}
            <span className="socket-name"><small>{t(`place.${p}`)}</small><b>{rune ? t(`rune.${rune}`) : open ? t('powers.empty') : t('powers.level', { n: level })}</b></span>
          </button>
        );
      })}
    </div>
  );
}

function PlaceList({ place, view, wear, t }: { place: Place; view: PowersView; wear: PowersActs['wear']; t: T }) {
  const { open, level, rune: inIt } = view.places[place];
  const runes = FAMILIES.map((f) => runeId(f, place));
  const have = runes.filter((r) => view.owned[r]);
  return (
    <>
      <Heading note={open ? undefined : t('powers.opens', { n: level })}>{t(`place.${place}`)}</Heading>
      {have.length === 0 ? <p className="powers-say">{t('powers.none')}</p> : place === 'great' && <p className="powers-say">{t('powers.great.when')}</p>}
      {[...have, ...runes.filter((r) => !view.owned[r])].map((r) => {
        const tier = view.owned[r];
        const body = <><span className="rune-art"><Drawn glyph={runeGlyph(r)} size={40} /></span>
          <span className="rune-words"><b>{t(`rune.${r}`)}{tier ? <Tier n={tier} /> : null}</b><span>{t(`rune.${r}.what`)}</span><small><Drawn glyph={familyGlyph(familyOf(r))} size={13} />{t(`family.${familyOf(r)}`)}{!tier && ` \u00B7 ${t('powers.unfound')}`}</small></span></>;
        return tier
          ? <button key={r} type="button" className="lit-row cut rune-row" disabled={!open} aria-pressed={r === inIt} data-testid={`rune-${r}`} style={tone(FAMILY_TONE[familyOf(r)])} onClick={() => wear(place, r === inIt ? null : r)} {...ownPress(`${r} ${r === inIt ? 'out' : 'in'}`)}>{body}{r === inIt && <Icon name="check" size={20} className="rune-in" />}</button>
          : <div key={r} className="rune-row rune-far" style={tone(FAMILY_TONE[familyOf(r)])}>{body}</div>;
      })}
    </>
  );
}

function HeartList({ view, wake, t, n }: { view: PowersView; wake: PowersActs['wake']; t: T; n: Record<Family, number> }) {
  const wakes = Object.fromEntries(FAMILIES.map((f) => [HEART_OF[f], f])) as Partial<Record<HeartId, Family>>;
  const rank = (h: HeartId) => (view.hearts.includes(h) ? 0 : 1);
  return (
    <>
      <Heading>{t('powers.heart')}</Heading>
      <p className="powers-say">{t('powers.heart.how')}</p>
      {[...HEARTS].sort((a, b) => rank(a) - rank(b)).map((h) => {
        const f = wakes[h], open = view.hearts.includes(h), has = f ? Math.min(TO_WAKE, n[f]) : 0;
        const body = <><span className="rune-art"><Drawn glyph={heartGlyph(h)} size={44} /></span>
          <span className="rune-words"><b>{t(`heart.${h}`)}</b><span>{t(`heart.${h}.what`)}</span>
            {!open && <small>{f && <span className="rune-tier">{Array.from({ length: TO_WAKE }, (_, i) => <i key={i} data-on={i < has} />)}</span>}{f ? t('powers.woken', { family: t(`family.${f}`) }) : t('powers.won', { who: t(`powers.who.${h as 'dragon' | 'giant'}`) })}</small>}</span></>;
        return open
          ? <button key={h} type="button" className="lit-row cut rune-row" aria-pressed={h === view.heart} data-testid={`heart-${h}`} style={tone(HEART_TONE[h])} onClick={() => wake(h)}>{body}{h === view.heart && <Icon name="check" size={20} className="rune-in" />}</button>
          : <div key={h} className="rune-row rune-far" style={tone(HEART_TONE[h])}>{body}</div>;
      })}
    </>
  );
}

function ElementLook({ id, view, t }: { id: ElementId; view: PowersView; t: T }) {
  const { icon, tone: c } = ELEMENT_LOOK[id], { open, level } = view.elements[id], key = String(ELEMENTS.indexOf(id) + 1), pad = usePad();
  return (
    <div className="element-look" style={tone(c)}>
      <div className="look-art"><Icon name={icon} size={84} /></div>
      <div className="look-name">{t(`element.${id}`)}{(pad || !isTouchDevice()) && <Key>{key}</Key>}</div>
      {!open && <div className="look-kind text-text-muted"><Icon name="lock" size={16} />{t('powers.opens', { n: level })}</div>}
      <dl>{(['quick', 'great', 'leaves'] as const).map((k) => <div key={k}><dt>{t(`powers.${k}`)}</dt><dd>{t(`element.${id}.${k}`)}</dd></div>)}</dl>
    </div>
  );
}

/** `bonds`: what is made of two families together, where that is on. `onChoose`: the way back to a choice of runes that was put off. */
export function HeartPage({ view, acts, onClose, onChoose, bonds = null }: { view: PowersView; acts: PowersActs & Partial<BondsActs>; onClose: () => void; onChoose?: (() => void) | undefined; bonds?: BondsView | null }) {
  const t: T = useT();
  // It opens on the bonds once there is one, or something to lay down; before that on the first place that could hold something and does not, so a new rune is one press from worn.
  const [looked, setLooked] = useState<Looked>(() => {
    const bare = PLACES.find((p) => view.places[p].open && !view.places[p].rune && FAMILIES.some((f) => view.owned[runeId(f, p)]));
    return bare ? { kind: 'place', id: bare } : bonds && (bonds.awake.length || bonds.curses.length || Object.keys(view.owned).length > 1) ? { kind: 'bond', id: null } : { kind: 'heart' };
  });
  const n = bonds?.counts ?? worn(view);
  return (
    <MenuPage testId="powers-page" label={t('powers.title')} onClose={onClose}>
      <div className="powers-page">
        <div className="elements" role="group" aria-label={t('powers.elements')}>
          {ELEMENTS.map((e) => (
            <button key={e} type="button" className="lit-row cut element" data-testid={`powers-element-${e}`} data-open={view.elements[e].open} aria-pressed={looked.kind === 'element' && looked.id === e} style={tone(ELEMENT_LOOK[e].tone)} onClick={() => setLooked({ kind: 'element', id: e })}>
              <Icon name={ELEMENT_LOOK[e].icon} size={34} /><span><b>{t(`element.${e}`)}</b>{!view.elements[e].open && <small>{t('powers.level', { n: view.elements[e].level })}</small>}</span>
            </button>
          ))}
          {bonds ? <BondStar view={bonds} looked={looked.kind === 'bond' ? looked.id : null} on={looked.kind === 'bond'} onLook={(id) => setLooked({ kind: 'bond', id })} /> : <div className="families">
            {FAMILIES.map((f) => (
              <span key={f} className="family" data-any={n[f] > 0} data-woken={n[f] >= TO_WAKE} style={tone(FAMILY_TONE[f])} title={t(`family.${f}.what`)}>
                <Drawn glyph={familyGlyph(f)} size={18} />{t(`family.${f}`)}<span className="rune-tier">{Array.from({ length: TO_WAKE }, (_, i) => <i key={i} data-on={i < n[f]} />)}</span>
              </span>
            ))}
          </div>}
        </div>
        <Wheel view={view} looked={looked} onLook={setLooked} t={t} />
        <div className="powers-side menu-scroll" key={looked.kind + ('id' in looked && looked.kind !== 'bond' ? looked.id : '')}>
          {onChoose && <Button className="choice-back" data-testid="choice-back" onClick={onChoose}>{t('powers.choose')}</Button>}
          {looked.kind === 'place' ? <PlaceList place={looked.id} view={view} wear={acts.wear} t={t} />
            : looked.kind === 'heart' ? <HeartList view={view} wake={acts.wake} t={t} n={n} />
            : looked.kind === 'bond' ? bonds && <BondList view={bonds} acts={{ swap: acts.swap!, lay: acts.lay! }} looked={looked.id} />
              : <ElementLook id={looked.id} view={view} t={t} />}
        </div>
      </div>
    </MenuPage>
  );
}

/** With this, something wakes; or something has no use. */
function Stirs({ s, t }: { s: Stir | undefined; t: T }) {
  if (!s) return null;
  const [a, b] = s.wakes[0]?.split('-') as [Family, Family] | undefined ?? [];
  return <>
    {(s.heart || a) && <span className="choice-stirs">{s.heart ? t('stones.heart', { heart: t(`heart.${s.heart}`) }) : t('stones.wakes', { a: t(`family.${a!}`), b: t(`family.${b!}`), name: t(`bond.${s.wakes[0]}`) })}</span>}
    {s.idle && <span className="choice-again">{t('stones.idle', { what: idleNames(s.idle, t) })}</span>}
  </>;
}

/** A level's gift, or a boss's: one of three. The choice is the button, so there is nothing to press after it. It covers the page, so it has a way
 *  out of its own, to what is worn: the same three wait. */
export function RuneChoice({ offer, view, onTake, onLater, stirs }: { offer: readonly Choice[]; view: PowersView; onTake: (rune: Choice) => void; onLater: () => void; /** What taking one would wake. */ stirs?: ((c: Choice) => Stir) | undefined }) {
  const t: T = useT(), { owned } = view, places = offer.map((r) => (isCurse(r) ? null : view.places[r.split('-')[1] as Place]));
  const keys = !usePad() && !isTouchDevice(); // a controller steps to one and presses A
  const cards = useRef<HTMLDivElement>(null);
  // 1 to 3 press a card, as the cards say.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const card = cards.current?.children[Number(/^Digit([1-3])$/.exec(e.code)?.[1]) - 1] as HTMLElement | undefined;
      if (card && !e.repeat && !e.metaKey && !e.ctrlKey) { e.stopImmediatePropagation(); card.click(); }
    };
    takeDigits(true);
    window.addEventListener('keydown', key, true);
    return () => { takeDigits(false); window.removeEventListener('keydown', key, true); };
  }, []);
  return (
    <div className="choice" role="dialog" aria-modal="true" aria-label={t('powers.choose')} data-testid="rune-choice">
      <h2>{t('powers.choose')}</h2>
      <p>{t(places.some((p) => !p || p.open) ? 'powers.choose.what' : 'powers.choose.waits')}</p>
      <div ref={cards} className="choice-cards">
        {offer.map((r, i) => (isCurse(r) ? (
          <button key={r} type="button" className="cut choice-card" data-testid={`choice-${r}`} style={{ ...tone(CURSE_TONE), '--turn': i } as CSSProperties} onClick={() => onTake(r)} {...ownPress(`take ${r}`)}>
            <small>{t('curse.title')}</small>
            <span className="choice-art"><Drawn glyph={curseGlyph(r)} size={104} /></span>
            <b>{t(`curse.${r}`)}</b>
            <span className="choice-what">{t(`curse.${r}.what`)}</span>
            <Stirs s={stirs?.(r)} t={t} />
            {keys && <Key className="choice-key">{i + 1}</Key>}
          </button>
        ) : (
          <button key={r} type="button" className="cut choice-card" data-testid={`choice-${r}`} style={{ ...tone(FAMILY_TONE[familyOf(r)]), '--turn': i } as CSSProperties} onClick={() => onTake(r)} {...ownPress(`take ${r} ${owned[r] ?? 0}`)}>
            <small>{t(`place.${r.split('-')[1] as Place}`)}</small>
            <span className="choice-art"><Drawn glyph={runeGlyph(r)} size={104} /></span>
            <b>{t(`rune.${r}`)}</b>
            <span className="choice-what">{t(`rune.${r}.what`)}</span>
            <span className="choice-family"><Drawn glyph={familyGlyph(familyOf(r))} size={16} />{t(`family.${familyOf(r)}`)}</span>
            {owned[r] ? <span className="choice-again"><Tier n={Math.min(TIERS, (owned[r] ?? 0) + 1)} />{t('powers.greater')}</span> : null}
            {places[i] && !places[i].open && <span className="choice-again"><Icon name="lock" size={15} />{t('powers.opens', { n: places[i].level })}</span>}
            <Stirs s={stirs?.(r)} t={t} />
            {keys && <Key className="choice-key">{i + 1}</Key>}
          </button>
        )))}
      </div>
      <Button variant="ghost" className="choice-later" data-testid="choice-later" onClick={onLater}>{t('powers.later')}</Button>
    </div>
  );
}
