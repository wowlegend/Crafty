// PowersPanel.tsx: the powers' tab. A choice that is owed comes first, one of three, and the next after it; then the page itself.
import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../../store/useGameStore.jsx';
import { ELEMENT_AT, PLACE_AT, bondsOf, countsOf, heartsOf, isOpen, otherWay, stirOf, type Book } from '../../powers/book.ts';
import { bonds } from '../../powers/on.ts';
import { playerPoint } from '../../game/playerPoint.ts';
import { takeDigits } from '../../input/bindings.ts';
import { hearthDistance } from '../../world/homeAnchor.ts';
import type { BondsView } from './Bonds.tsx';
import { HeartPage, RuneChoice } from './HeartPage.tsx';
import { ELEMENTS, PLACES, type PowersView } from './roster.ts';

export const viewOf = (b: Book, level: number): PowersView => ({
  elements: Object.fromEntries(ELEMENTS.map((e) => [e, { open: b.open.includes(e), level: ELEMENT_AT[e] }])) as PowersView['elements'],
  places: Object.fromEntries(PLACES.map((p) => [p, { open: isOpen(p, level), level: PLACE_AT[p], rune: b.worn[p] ?? null }])) as PowersView['places'],
  owned: b.owned, heart: b.heart, hearts: heartsOf(b),
});

/** How far from the pad one with a price can be laid down. */
const HOME_M = 6;
/** The other way, where it is another at all. */
function asideOf(b: Book, level: number): BondsView['aside'] {
  const o = b.aside ?? otherWay(b, level), it = { worn: o.worn, owned: b.owned };
  if (!Object.keys(o.worn).length || PLACES.every((p) => o.worn[p] === b.worn[p])) return null;
  return { heart: o.heart, bonds: bondsOf(it), kept: !!b.aside };
}
const bondsView = (b: Book, level: number, home: boolean): BondsView | null => (bonds.on ? { counts: countsOf(b), awake: bondsOf(b), known: b.known ?? [], curses: b.curses ?? [], home, aside: asideOf(b, level) } : null);

export function PowersPanel({ onClose }: { onClose: () => void }) {
  const { book, level } = useGameStore(useShallow((s) => ({ book: s.runeBook, level: s.level })));
  const act = useGameStore.getState();
  useEffect(() => { act.offerRunes?.(); }, [act, book.owed.length]);
  const view = useMemo(() => viewOf(book, level), [book, level]);
  // The world stands still behind the page, so where the player is, is where they opened it.
  const together = useMemo(() => { const p = playerPoint(act.gameCamera?.position); return bondsView(book, level, !!p && hearthDistance(p.x, p.z) < HOME_M); }, [act, book, level]);
  const [later, putOff] = useState(false); // the page first, and the choice when they are ready
  const offer = later ? null : book.offer;
  // 1 to 3 take one, as the cards say.
  useEffect(() => {
    if (!offer) return;
    const key = (e: KeyboardEvent) => { const r = offer[Number(/^Digit([1-3])$/.exec(e.code)?.[1]) - 1]; if (r && !e.repeat && !e.metaKey && !e.ctrlKey) { e.stopImmediatePropagation(); act.takeRune?.(r); } };
    takeDigits(true);
    window.addEventListener('keydown', key, true);
    return () => { takeDigits(false); window.removeEventListener('keydown', key, true); };
  }, [offer, act]);
  return (
    <>
      <HeartPage key={offer ? 'choosing' : 'page'} view={view} bonds={together} acts={{ wear: (p, r) => act.wearRune?.(p, r), wake: (h) => act.wearHeart?.(h), swap: () => act.swapRunes?.(), lay: (c) => act.layCurse?.(c) }} onClose={onClose} onChoose={later && book.offer ? () => putOff(false) : undefined} />
      {offer && <RuneChoice key={offer.join()} offer={offer} view={view} onTake={(r) => act.takeRune?.(r)} onLater={() => putOff(true)} stirs={bonds.on ? (c) => stirOf(book, c, level) : undefined} />}
    </>
  );
}
