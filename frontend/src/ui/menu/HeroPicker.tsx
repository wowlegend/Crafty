// HeroPicker.tsx: which hero the player is. A press changes the body at once, wherever they stand.
import { useT, type Line } from '../../i18n/i18n.ts';
import { chooseHero, HEROES, useOwnHero } from '../../game/heroes.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { Icon } from '../primitives/index.ts';
import { Heading } from './MenuPage.jsx';

export const FACES = import.meta.glob<string>('../heroes/*.webp', { query: '?url', import: 'default', eager: true });

/** A phone held upright has no room for a line under them (theme/menu.css). */
const narrow = () => window.matchMedia?.('(max-width: 760px)').matches;
/** `dyes`: the colours stand open beside them (LookPicker.tsx), and `onDyes` opens and shuts that. */
export function HeroPicker({ dyes, onDyes }: { dyes: boolean; onDyes: () => void }) {
  const t = useT(), hero = useOwnHero((s) => s.hero);
  return (
    <div className="menu-col heroes-col">
      <Heading note={t(`hero.${HEROES[hero].id}` as Line)}>{t('hero.yours')}</Heading>
      <div className="heroes" role="group" aria-label={t('hero.yours')}>
        {HEROES.map(({ id }, i) => (
          <button key={id} type="button" data-testid={`hero-${id}`} aria-pressed={hero === i} aria-label={t(`hero.${id}` as Line)} title={t(`hero.${id}` as Line)} onClick={() => { chooseHero(i); if (HEROES[i].child && narrow()) useGameStore.getState().addNotification?.('hero.child', 'info'); }}>
            <img src={FACES[`../heroes/${id}.webp`]} alt="" draggable={false} />
          </button>
        ))}
        <button type="button" className="dyes-open" data-testid="hero-look" aria-pressed={dyes} aria-label={t('look.title')} title={t('look.title')} onClick={onDyes}><Icon name="brush" size={30} /></button>
      </div>
      {HEROES[hero].child && <p className="counter-note">{t('hero.child')}</p>}
    </div>
  );
}
