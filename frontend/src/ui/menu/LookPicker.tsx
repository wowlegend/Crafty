// LookPicker.tsx: the hat, the hair, what comes up in their steps, and the colours of the hero's hair, skin, clothes and fire (game/looks.ts), in the bag's page beside the window they stand in:
// a press is seen on them at once. A hat or a step that is still to be won stands here too, and says where.
import { useEffect } from 'react';
import { atTheEar } from '../../audio/atTheEar.ts';
import { armourLook, HATS, inHat } from '../../game/armour.ts';
import { wakeFace } from '../../game/faceView.ts';
import { HEROES, useOwnHero } from '../../game/heroes.ts';
import { chooseLook, hatsOwned, PAINTED, PARTS, STEPS, stepsOwned, STYLES, SWATCHES, useOwnLook, WARM_FIRE, isColoured, type Part } from '../../game/looks.ts';
import { useT, type Line } from '../../i18n/i18n.ts';
import { leadsWorld } from '../../net/company.ts';
import { lookUp, useKeptHero } from '../../net/keptHero.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { Button, Icon } from '../primitives/index.ts';
import { Heading } from './MenuPage.jsx';

const HAT_PICTURES = import.meta.glob<string>('../hats/*.webp', { query: '?url', import: 'default', eager: true });
const HAIR_PICTURES = import.meta.glob<string>('../styles/*.webp', { query: '?url', import: 'default', eager: true });
const STEP_PICTURES = import.meta.glob<string>('../steps/*.webp', { query: '?url', import: 'default', eager: true });
const BARE_HEAD = HATS.findIndex((h) => h.suit === '-') + 1;
const COLOURED = PARTS.filter(isColoured);

/** What came with the founder's pack (data/shop.ts), put on and off as a hat is; the book; and the way to the pack, where this site sells it and it is not theirs yet. */
function Founder({ pick }: { pick: (part: Part, n: number) => void }) {
  const t = useT(), { state, shop, owns } = useKeptHero(), owned = owns.includes('founder'), look = useOwnLook((s) => s.look);
  useEffect(() => { if (state === null) void lookUp(); }, [state]);
  if (!owned && !shop) return null;
  const open = () => { useGameStore.getState().setShowInventory(false); useGameStore.getState().setShowShop(true); };
  return (
    <section className="menu-col" style={{ minHeight: 'auto' }} data-testid="look-founder">
      <Heading>{t('look.founder')}</Heading>
      <div className="founder-row">
        {owned && (['cape', 'lamp'] as const).map((part) => <Button key={part} variant="secondary" aria-pressed={look[part] > 0} data-testid={`look-${part}`} onClick={() => pick(part, look[part] ? 0 : 1)}><Icon name={part === 'cape' ? 'hide' : 'fire'} size={20} />{t(`look.${part}`)}</Button>)}
        <Button variant="secondary" data-testid="look-book" onClick={open}><Icon name="book" size={20} />{t(owned ? 'look.book' : 'look.pack')}</Button>
      </div>
    </section>
  );
}

export function LookPicker() {
  const t = useT(), look = useOwnLook((s) => s.look), missions = useGameStore((s) => s.missions), { id, cloth } = HEROES[useOwnHero((s) => s.hero)], mine = hatsOwned(leadsWorld() ? missions : undefined), treads = stepsOwned();
  const covered = useGameStore((s) => inHat(armourLook(s.equipment), look.hat)[0] !== '-'); // and a style would not be seen
  const pick = (part: Part, n: number) => { chooseLook(part, n); wakeFace(); atTheEar('grab', 1.1); };
  const hatName = (h: (typeof HATS)[number]) => t(`hat.${h.id}`);
  return (
    <div className="menu-scroll menu-col" data-testid="look-picker" style={{ gap: 18 }}>
      <Founder pick={pick} />
      <section className="menu-col" style={{ minHeight: 'auto' }}>
        <Heading>{t('look.hat')}</Heading>
        <div className="hats" role="group" aria-label={t('look.hat')}>
          <button type="button" aria-pressed={look.hat === 0} aria-label={t('hat.none')} title={t('hat.none')} onClick={() => pick('hat', 0)}><Icon name="void" size={30} /></button>
          <button type="button" data-testid="hat-bare" aria-pressed={look.hat === BARE_HEAD} aria-label={t('hat.bare')} title={t('hat.bare')} onClick={() => pick('hat', BARE_HEAD)}><img src={HAIR_PICTURES['../styles/own.webp']} alt="" draggable={false} /></button>
          {HATS.map((h, i) => {
            if (h.suit === '-') return null;
            const has = mine.has(i + 1), from = 'from' in h ? h.from : '', says = has || !from ? hatName(h) : t('hat.win', { hat: hatName(h), mission: t(`mission.${from}.title` as Line) });
            return (
              <button key={h.id} type="button" data-testid={`hat-${h.id}`} aria-pressed={look.hat === i + 1} aria-disabled={!has || undefined} aria-label={says} title={says} onClick={() => { if (has) pick('hat', i + 1); else atTheEar('uiClose', 0.8); }}>
                <img src={HAT_PICTURES[`../hats/${h.id}.webp`]} alt="" draggable={false} />
                {!has && <small>{t(`mission.${from}.title` as Line)}</small>}
              </button>
            );
          })}
        </div>
      </section>
      <section className="menu-col" style={{ minHeight: 'auto' }}>
        <Heading>{t('look.style')}</Heading>
        <div className="hats" role="group" aria-label={t('look.style')}>
          {(['own', ...STYLES] as const).map((s, n) => (
            <button key={s} type="button" data-testid={`style-${s}`} aria-pressed={look.style === n} aria-label={t(`style.${s}`)} title={t(`style.${s}`)} onClick={() => { pick('style', n); if (covered) chooseLook('hat', BARE_HEAD); }}>
              <img src={HAIR_PICTURES[`../styles/${s}.webp`]} alt="" draggable={false} />
            </button>
          ))}
        </div>
      </section>
      <section className="menu-col" style={{ minHeight: 'auto' }}>
        <Heading>{t('look.step')}</Heading>
        <div className="hats" role="group" aria-label={t('look.step')}>
          <button type="button" aria-pressed={look.step === 0} aria-label={t('step.none')} title={t('step.none')} onClick={() => pick('step', 0)}><Icon name="void" size={30} /></button>
          {STEPS.map((s, i) => {
            const has = treads.has(i + 1), from = 'of' in s ? t(`step.from.${s.id}`) : '', name = t(`step.${s.id}`), says = has ? name : t(s.id === 'stars' ? 'step.win.stars' : 'step.win', { step: name, from });
            return (
              <button key={s.id} type="button" data-testid={`step-${s.id}`} aria-pressed={look.step === i + 1} aria-disabled={!has || undefined} aria-label={says} title={says} onClick={() => { if (has) pick('step', i + 1); else atTheEar('uiClose', 0.8); }}>
                <img src={STEP_PICTURES[`../steps/${s.id}.webp`]} alt="" draggable={false} />
                {!has && <small>{from}</small>}
              </button>
            );
          })}
        </div>
      </section>
      {COLOURED.map((part) => {
        const own = part === 'cloth' ? cloth : part === 'fire' ? WARM_FIRE : PAINTED[id][part];
        return (
          <section key={part} className="menu-col" style={{ minHeight: 'auto' }}>
            <Heading>{t(`look.${part}`)}</Heading>
            <div className="dyes" role="group" aria-label={t(`look.${part}`)}>
              {[own, ...SWATCHES[part]].map((colour, n) => (
                <button key={n} type="button" className="dye" style={{ background: colour }} aria-pressed={look[part] === n} data-own={n === 0 || undefined}
                  aria-label={n === 0 ? t('look.own') : t('look.colour', { n })} title={n === 0 ? t('look.own') : undefined} onClick={() => pick(part, n)} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
