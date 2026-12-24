// PowersPanel.tsx: the powers' tab. A choice that is owed comes first, one of three, and the next after it; then the page itself.
import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../../store/useGameStore.jsx';
import { ELEMENT_AT, PLACE_AT, heartsOf, isOpen, type Book } from '../../powers/book.ts';
import { HeartPage, RuneChoice } from './HeartPage.tsx';
import { ELEMENTS, PLACES, type PowersView } from './roster.ts';

export const viewOf = (b: Book, level: number): PowersView => ({
  elements: Object.fromEntries(ELEMENTS.map((e) => [e, { open: b.open.includes(e), level: ELEMENT_AT[e] }])) as PowersView['elements'],
  places: Object.fromEntries(PLACES.map((p) => [p, { open: isOpen(p, level), level: PLACE_AT[p], rune: b.worn[p] ?? null }])) as PowersView['places'],
  owned: b.owned, heart: b.heart, hearts: heartsOf(b),
});

export function PowersPanel({ onClose }: { onClose: () => void }) {
  const { book, level } = useGameStore(useShallow((s) => ({ book: s.runeBook, level: s.level })));
  const act = useGameStore.getState();
  useEffect(() => { act.offerRunes?.(); }, [act, book.owed.length]);
  const view = useMemo(() => viewOf(book, level), [book, level]);
  const [later, putOff] = useState(false); // the page first, and the choice when they are ready
  const offer = later ? null : book.offer;
  // 1 to 3 take one, as the cards say.
  useEffect(() => {
    if (!offer) return;
    const key = (e: KeyboardEvent) => { const r = offer[Number(/^Digit([1-3])$/.exec(e.code)?.[1]) - 1]; if (r && !e.repeat && !e.metaKey && !e.ctrlKey) { e.stopImmediatePropagation(); act.takeRune?.(r); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [offer, act]);
  return (
    <>
      <HeartPage key={offer ? 'choosing' : 'page'} view={view} acts={{ wear: (p, r) => act.wearRune?.(p, r), wake: (h) => act.wearHeart?.(h) }} onClose={onClose} onChoose={later && book.offer ? () => putOff(false) : undefined} />
      {offer && <RuneChoice key={offer.join()} offer={offer} view={view} onTake={(r) => act.takeRune?.(r)} onLater={() => putOff(true)} />}
    </>
  );
}
