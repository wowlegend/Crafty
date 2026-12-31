// SuitLines.tsx: what a piece of a lord's suit (game/sets.ts) says for itself: whose it was, how much of the suit is won, and its two powers, lit once they are awake.
import { useGameStore } from '../../store/useGameStore.jsx';
import { piecesOn, SETS, setOf, WAKES, type Trophy } from '../../game/sets.ts';
import { nameOf } from '../../night/lords/words.ts';
import { useT } from '../../i18n/i18n.ts';

/** `brief`: without the powers. */
export function SuitLines({ name, className, brief = false }: { name: string; className?: string; brief?: boolean }) {
  const t = useT(), id = setOf(name), whose = useGameStore((s) => s.trophies?.[name as Trophy]);
  const on = useGameStore((s) => (id ? piecesOn(s.equipment, id) : 0)), won = useGameStore((s) => (id ? SETS[id].filter((i) => s.trophies?.[i]).length : 0));
  if (!id) return null;
  return (
    <div className={`suit-lines ${className ?? ''}`} data-testid="suit-lines" data-on={on}>
      <p className="suit-whose">{whose && t('suit.off', { name: nameOf(t, [whose[0], whose[1]]), n: whose[2] })}{' '}{t('suit.won', { n: won, of: SETS[id].length })}</p>
      {!brief && WAKES.map((n, i) => <p key={n} data-awake={on >= n}><b>{t('suit.with', { n })}</b> {t(`suit.${id}.${i as 0 | 1}`)}</p>)}
    </div>
  );
}
