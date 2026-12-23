import { useGameStore } from '../../store/useGameStore.jsx';
import { useT } from '../../i18n/i18n.ts';
import { isTouchDevice } from '../../input/touchDevice.ts';
import { Icon, Key, SpellRing } from '../primitives/index.ts';
import type { SpellId } from '../../game/spells.ts';
import type { Element } from '../../store/gameState.ts';
import { castNumbers } from '../../utils/spellCast.js';
import { MenuPage, Heading } from './MenuPage.jsx';

const SPELLS = [
  { id: 'fireball', spell: 'fire' },
  { id: 'iceball', spell: 'ice' },
  { id: 'lightning', spell: 'lightning' },
  { id: 'arcane', spell: 'arcane' },
] as const satisfies readonly { id: SpellId; spell: Element }[];

/** The four spells, one of them in hand, each with what a cast does and costs at the player's level. A press takes another. */
export const MagicSystem = ({ onClose }: { onClose: () => void }) => {
  const t = useT();
  const active = useGameStore((s) => s.activeSpell);
  const setActive = useGameStore((s) => s.setActiveSpell);
  useGameStore((s) => s.level); // redrawn as the numbers grow
  return (
    <MenuPage testId="magic-panel" label={t('panel.magicSpells')} onClose={onClose}>
      <Heading>{t('spells.hand')}</Heading>
      <div className="spells menu-scroll">
        {SPELLS.map(({ id, spell }, i) => {
          const { damage, mana } = castNumbers(useGameStore.getState(), id);
          return (
          <button key={id} type="button" className={`cut lit-row spell-card text-spell-${spell}`} aria-pressed={active === id} data-spell={id} onClick={() => setActive(id)}>
            <SpellRing spell={spell} size={96}><Icon name={spell} size={54} /></SpellRing>
            <span className="spell-name">{t(`magic.${id}`)}{!isTouchDevice() && <Key>{i + 1}</Key>}</span>
            <span className="spell-what">{t(`magic.${id}.what`)}</span>
            <span className="spell-cost"><b><Icon name="impact" size={18} />{t('spells.damage', { n: damage })}</b><b className="text-info"><Icon name="mana" size={18} />{t('spells.mana', { n: mana })}</b></span>
          </button>
          );
        })}
      </div>
    </MenuPage>
  );
};
