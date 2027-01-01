// StoneWords.tsx: what the screen says of the stones (powers/stones): of the one that is looked at, what it does and what it would wake; and, as something wakes,
// what it is. Everything else about them is out in the world.
import type { CSSProperties } from 'react';
import { useT, type Line } from '../../i18n/i18n.ts';
import { mergeStrings } from '../../night/nightStrings.js';
import { BOND_STRINGS } from '../../i18n/bondStrings.ts';
import { POWER_STRINGS } from '../../i18n/powerStrings.ts';
import { Drawn, Key } from '../primitives/index.ts';
import { keyName, usePad } from '../../input/pad.ts';
import { isTouchDevice } from '../../input/touchDevice';
import { useGameStore } from '../../store/useGameStore.jsx';
import { TIERS, familyOf, placeOf, type Rune } from '../../powers/runes.ts';
import { isCurse } from '../../powers/curses.ts';
import { familiesOf } from '../../powers/bonds.ts';
import { CURSE_TONE, FAMILY_TONE } from '../../powers/tones.ts';
import { useStones, type Stone } from '../../powers/stones/stones.ts';
import { useWaking, familiesIn, type Waking } from '../../powers/stones/waking.ts';
import { curseGlyph } from '../../powers/stones/glyphs.ts';
import { HEART_TONE, familyGlyph, heartGlyph, idleNames } from './roster.ts';
import '../../theme/stones.css';

mergeStrings(POWER_STRINGS);
mergeStrings(BOND_STRINGS);

const tone = (c: string) => ({ '--tone': c }) as CSSProperties;

/** The one line under what it does: what taking it would wake, before what it would cost. */
export function changes(s: Stone, t: (key: Line, vars?: Record<string, string>) => string): { text: string; wakes: boolean; what?: string } | null {
  const { c, stir, had } = s;
  if (isCurse(c)) return { text: t('stones.price'), wakes: false };
  const sleeps = stir.sleeps.length ? ` \u00B7 ${t('stones.sleeps', { name: t(`bond.${stir.sleeps[0]}`) })}` : ''; // also beside what wakes: a pair that was chosen was broken without a word
  if (stir.heart) return { text: t('stones.heart', { heart: t(`heart.${stir.heart}`) }) + sleeps, wakes: true, what: t(`heart.${stir.heart}.what`) };
  if (stir.wakes.length) { const [a, b] = familiesOf(stir.wakes[0]); return { text: t('stones.wakes', { a: t(`family.${a}`), b: t(`family.${b}`), name: t(`bond.${stir.wakes[0]}`) }) + sleeps, wakes: true, what: t(`bond.${stir.wakes[0]}.what`) }; }
  if (had) return { text: had + 1 >= TIERS ? t('stones.whole', { family: t(`family.${familyOf(c)}`) }) : t('stones.greater'), wakes: false };
  const instead = stir.instead ? t('stones.instead', { rune: t(`rune.${stir.instead}`) }) : '';
  if (stir.sleeps.length) return { text: [instead, t('stones.sleeps', { name: t(`bond.${stir.sleeps[0]}`) })].filter(Boolean).join(' \u00B7 '), wakes: false };
  return instead ? { text: instead, wakes: false } : null;
}

function Looked({ s }: { s: Stone }) {
  const t = useT(), c = s.c, more = changes(s, t as never);
  const place = isCurse(c) ? null : placeOf(c as Rune), fresh = useGameStore((g) => g.level < 9), pad = usePad();
  // What a heavy blow is, and how a spell is held, for whoever is offered one before they have been told.
  const how = !fresh || isTouchDevice() && !pad ? null : place === 'heavy' ? t('stones.how.heavy', { attack: pad ? keyName('LMB') : t('stones.how.mouse') }) : place === 'great' ? t('stones.how.great') : null;
  const families = useGameStore((g) => Object.keys(g.runeBook.owned).length > 0); // a family is nothing to know of before there are two runes to go together
  return (
    <div className="stone-say halo" data-testid="stone-say" data-rune={c} key={c} style={tone(isCurse(c) ? CURSE_TONE : FAMILY_TONE[familyOf(c)])}>
      <small>{isCurse(c) ? t('curse.title') : <><Drawn glyph={familyGlyph(familyOf(c))} size={15} />{t(`stones.for.${placeOf(c as Rune)}`)}{families && ` \u00B7 ${t(`family.${familyOf(c)}`)}`}</>}</small>
      <p>{t((isCurse(c) ? `curse.${c}.what` : `rune.${c}.what`) as Line)}</p>
      {how && <b data-testid="stone-how">{how}</b>}
      {more && <b data-wakes={more.wakes || undefined}>{more.text}</b>}
      {more?.what && <p className="stone-wakes">{more.what}</p>}
      {s.stir.idle && <b data-testid="stone-idle">{t('stones.idle', { what: idleNames(s.stir.idle, t) })}</b>}
    </div>
  );
}

function Woke({ w }: { w: Waking }) {
  const t = useT(), pad = usePad(), fams = familiesIn(w), c = w.kind === 'heart' ? HEART_TONE[w.id] : w.kind === 'curse' ? CURSE_TONE : FAMILY_TONE[fams[0]];
  return (
    <div className="waking halo" data-testid="waking" data-waking={w.id} role="status" style={{ ...tone(c), '--other': fams[1] ? FAMILY_TONE[fams[1]] : c } as CSSProperties}>
      <span className="waking-art">{w.kind === 'bond' ? fams.map((f) => <Drawn key={f} glyph={familyGlyph(f)} size={54} style={{ color: FAMILY_TONE[f] }} />) : <Drawn glyph={w.kind === 'heart' ? heartGlyph(w.id) : curseGlyph(w.id)} size={74} />}</span>
      <small>{w.kind === 'heart' ? '' : w.kind === 'curse' ? t('waking.curse') : t('waking.bond', { a: t(`family.${fams[0]}`), b: t(`family.${fams[1]}`) })}</small>
      <h2>{w.kind === 'heart' ? t('waking.heart', { heart: t(`heart.${w.id}`) }) : t(`${w.kind}.${w.id}` as Line)}</h2>
      <p>{t(`${w.kind}.${w.id}.what` as Line)}</p>
      {w.kind === 'heart' && <b>{isTouchDevice() && !pad ? t('stones.full') : <Pressed line={t('waking.heart.key', { key: '\u0001' })} />}</b>}
    </div>
  );
}
/** The key stands in its line as a key. */
const Pressed = ({ line }: { line: string }) => { const [a, b] = line.split('\u0001'); return <>{a}<Key>R</Key>{b}</>; };

export default function StoneWords() {
  const looked = useStones((s) => s.looked), now = useWaking((s) => s.now);
  return <>{looked && !now && <Looked s={looked} />}{now && <Woke key={now.id} w={now} />}</>;
}
