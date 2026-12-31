// HeroPicker.tsx: which hero the player is. A press changes the body at once, wherever they stand.
import { useT, type Line } from '../../i18n/i18n.ts';
import { chooseHero, HEROES, useOwnHero } from '../../game/heroes.ts';
import { Heading } from './MenuPage.jsx';

export const FACES = import.meta.glob<string>('../heroes/*.webp', { query: '?url', import: 'default', eager: true });

export function HeroPicker() {
  const t = useT(), hero = useOwnHero((s) => s.hero);
  return (
    <div className="menu-col heroes-col">
      <Heading note={t(`hero.${HEROES[hero].id}` as Line)}>{t('hero.yours')}</Heading>
      <div className="heroes" role="group" aria-label={t('hero.yours')}>
        {HEROES.map(({ id }, i) => (
          <button key={id} type="button" data-testid={`hero-${id}`} aria-pressed={hero === i} aria-label={t(`hero.${id}` as Line)} title={t(`hero.${id}` as Line)} onClick={() => chooseHero(i)}>
            <img src={FACES[`../heroes/${id}.webp`]} alt="" draggable={false} />
          </button>
        ))}
      </div>
    </div>
  );
}
