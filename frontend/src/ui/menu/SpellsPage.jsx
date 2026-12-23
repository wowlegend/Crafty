import { useGameStore } from '../../store/useGameStore';
import { useT } from '../../i18n/i18n.js';
import { isTouchDevice } from '../../input/touchDevice';
import { Icon, Key, SpellRing } from '../primitives/index.js';
import { MenuPage, Heading } from './MenuPage.jsx';

const SPELLS = [
  { id: 'fireball', spell: 'fire', icon: 'fire', damage: 50, mana: 15 },
  { id: 'iceball', spell: 'ice', icon: 'ice', damage: 40, mana: 12 },
  { id: 'lightning', spell: 'lightning', icon: 'lightning', damage: 75, mana: 25 },
  { id: 'arcane', spell: 'arcane', icon: 'arcane', damage: 60, mana: 18 },
];

/** The four spells, one of them in hand. A press takes another. */
export const MagicSystem = ({ onClose }) => {
  const t = useT();
  const active = useGameStore((s) => s.activeSpell);
  const setActive = useGameStore((s) => s.setActiveSpell);
  return (
    <MenuPage testId="magic-panel" label={t('panel.magicSpells')} onClose={onClose}>
      <Heading>{t('spells.hand')}</Heading>
      <div className="spells menu-scroll">
        {SPELLS.map(({ id, spell, icon, damage, mana }, i) => (
          <button key={id} type="button" className={`cut lit-row spell-card text-spell-${spell}`} aria-pressed={active === id} data-spell={id} onClick={() => setActive(id)}>
            <SpellRing spell={spell} size={96}><Icon name={icon} size={54} /></SpellRing>
            <span className="spell-name">{t(`magic.${id}`)}{!isTouchDevice() && <Key>{i + 1}</Key>}</span>
            <span className="spell-what">{t(`magic.${id}.what`)}</span>
            <span className="spell-cost"><b><Icon name="impact" size={18} />{t('spells.damage', { n: damage })}</b><b className="text-info"><Icon name="mana" size={18} />{t('spells.mana', { n: mana })}</b></span>
          </button>
        ))}
      </div>
    </MenuPage>
  );
};
