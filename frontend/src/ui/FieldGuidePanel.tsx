import React, { useEffect, useMemo, useState } from 'react';
import { Panel, Icon, Button, Slot } from './primitives/index.ts';
import { MenuPage, Heading } from './menu/MenuPage.jsx';
import { useT } from '../i18n/i18n.ts';
import { keyName } from '../input/pad.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { CREATURE_DEFS, type CreatureDef } from '../game/creatureRoster.ts';
import type { CreatureId } from '../game/creatureIds.ts';
import type { Element, GameState } from '../store/gameState.ts';
import { CREATURES } from '../game/creatures.ts';
import { guideState, starterOffered } from '../game/fieldGuide.ts';
import { kindName } from '../game/creatureName.ts';
import { ONE_IN } from '../game/starlit.ts';
import { lineKey, type Legend } from '../i18n/creatureStrings.ts';
import { loadCreatures } from '../creatures/creatureLoader.ts';
import { FishCount, FishGrid, FishLook } from '../fishing/FishPage.tsx';
import { adoptCreature } from '../world/squadPersistence.ts';
import { Portrait } from './Portrait.tsx';
import { SquadCount, SquadGrid, SquadLook } from './SquadPage.tsx';

// The Journal's Creatures tab: the player's squad (ui/SquadPage.tsx), and the roster as a field guide. A creature the world has not shown the player is a shadow
// with no name; a seen one has its name, portrait and story; a bound one is marked so. An on-demand panel, so it rides
// the lazy panel chunk (ui/panels/lazyPanels.js). Its words come with the creature chunk (creatures/creatureChunk.js),
// which it fetches on open in case the world has not brought it yet.
const ELEMENTS: readonly Element[] = ['fire', 'ice', 'lightning', 'arcane'];
const FISH_TAB = 'fish'; // beside the elements: what the player has pulled out of the water
const SQUAD_TAB = 'squad'; // and before them: who follows the player. The Bind key opens the page there (player/snare.ts)
const ELEMENT_TEXT: Readonly<Record<Element, string>> = { fire: 'text-spell-fire', ice: 'text-spell-ice', lightning: 'text-spell-lightning', arcane: 'text-spell-arcane' };

/** The creature looked at. One not yet met keeps its secret: a shadow, and how to find it. */
function Detail({ def, state, starlit }: { def: CreatureDef; state: ReturnType<typeof guideState>; starlit: boolean }) {
  const t = useT();
  const [plain, setPlain] = useState(false), lit = starlit && !plain;
  const c = CREATURES[def.id];
  const lands = t(`fieldGuide.lands.${c.element}`);
  const where = c.legend ? t('fieldGuide.whereNight', { lands }) : t('fieldGuide.where', { lands });
  const met = state !== 'unseen';
  const next = c.evolvesTo ? t('fieldGuide.evolves', { name: t(`mob.${c.evolvesTo}.one`), n: c.evolveWins ?? 0 })
    : c.legend ? t('fieldGuide.legendary') : t('fieldGuide.final');
  return (
    <Panel variant="base" className="look creature-look" data-testid="field-guide-detail">
      <div className={`look-art ${ELEMENT_TEXT[c.element]}`}><Portrait id={def.id} shadow={!met} starlit={lit} size={210} /></div>
      <div className="look-name">{met ? kindName(t, def.id, lit) : t('fieldGuide.unseen')}</div>
      <div className={`look-kind ${ELEMENT_TEXT[c.element]}`}><Icon name={c.element} size={18} />{t(`element.${c.element}`)}{met && ` \u00B7 ${c.legend ? t(`creature.${def.id as Legend}.title`) : `${t(lineKey(c.line))} \u00B7 ${t('fieldGuide.stage', { n: c.stage })}`}`}</div>
      {met && <p className="look-text">{t(`creature.${def.id}.blurb`)}</p>}
      <p className="look-text text-text-muted">{where}</p>
      {met && <>
        <p className="look-text text-text-muted">{next}</p>
        <p className="look-text text-accent-raise" data-testid="field-guide-skill">{t('fieldGuide.skill', { skill: t(`creature.${def.id}.skill`) })}</p>
      </>}
      {state === 'bound' && <div className="look-kind text-success"><Icon name="check" size={18} />{t('fieldGuide.bound')}</div>}
      {starlit ? <Button variant="secondary" data-testid="field-guide-starlit" onClick={() => setPlain(!plain)}><Icon name="star" size={18} />{t(plain ? 'fieldGuide.starlit.yes' : 'fieldGuide.starlit.no')}</Button>
        : met && !c.legend && <p className="look-text text-text-muted">{t('fieldGuide.starlit.none', { n: ONE_IN })}</p>}
    </Panel>
  );
}

// The four first stages a world with no creature yet is offered (game/fieldGuide.js starterOffered), one of each element.
const STARTERS = CREATURE_DEFS.filter((d) => d.starter);

function StarterChoice({ onChosen }: { onChosen: () => void }) {
  const t = useT();
  const choose = (id: CreatureId) => {
    if (!adoptCreature(useGameStore, { type: id })) return;
    const s = useGameStore.getState();
    s.noteCreatures?.([], [id]);
    s.addNotification?.(t('notice.starterJoined', { name: t(`mob.${id}.one`) }), 'success');
    onChosen();
  };
  return (
    <section data-testid="starter-choice">
      <Heading>{t('starter.title')}</Heading>
      <p className="menu-key">{t('starter.hint')}</p>
      <div className="starters">
        {STARTERS.map((d) => {
          const c = CREATURES[d.id];
          return (
            <Panel key={d.id} variant="base" className="starter" data-testid={`starter-${d.id}`}>
              <Portrait id={d.id} size={112} />
              <b>{t(`mob.${d.id}.one`)}</b>
              <span className={`look-kind ${ELEMENT_TEXT[c.element]}`}><Icon name={c.element} size={16} />{t(`element.${c.element}`)}</span>
              <small>{t(`creature.${d.id}.skill`)}</small>
              <Button onClick={() => choose(d.id)} data-testid={`starter-choose-${d.id}`}>{t('starter.choose')}</Button>
            </Panel>
          );
        })}
      </div>
    </section>
  );
}

/** The storm pup the player keeps (pets/pup.ts): its name, how far it has grown, and a way to name it again. */
function PupRow({ pup, onRename }: { pup: NonNullable<GameState['pup']>; onRename: () => void }) {
  const t = useT();
  return (
    <div className="pup-row" data-testid="field-guide-pup">
      <Icon name="paw" size={30} className="text-accent" />
      <span><b>{pup.name || t('pup.unnamed')}</b><small>{t(`pup.stage.${pup.stage}`)}</small></span>
      <Button variant="secondary" data-testid="field-guide-rename" onClick={onRename}>{pup.name ? t('pup.rename') : t('pup.name.title')}</Button>
    </div>
  );
}

export const FieldGuidePanel = React.memo(({ onClose }: { onClose: () => void }) => {
  const t = useT();
  const guide = useGameStore((s) => s.fieldGuide);
  const ready = useGameStore((s) => s.creaturesReady);
  const squad = useGameStore((s) => s.squad);
  const pup = useGameStore((s) => s.pup);
  const rename = () => { onClose(); useGameStore.getState().setShowPupName(true); };
  useEffect(() => { loadCreatures().catch(() => {}); }, []);
  const [element, setElement] = useState<Element | typeof FISH_TAB | typeof SQUAD_TAB>(() => { const s = useGameStore.getState(); return s.binds > 0 || s.squad.length ? SQUAD_TAB : 'fire'; });
  const fish = element === FISH_TAB, mine = element === SQUAD_TAB;
  const open = (tab: typeof element) => { setElement(tab); setPicked(null); };
  const shown = useMemo(() => CREATURE_DEFS.filter((d) => d.el === element), [element]);
  const [picked, setPicked] = useState<string | null>(null);
  const current = shown.find((d) => d.id === picked) || shown.find((d) => guideState(guide, d.id) !== 'unseen') || shown[0];
  return (
    <MenuPage testId="field-guide-panel" label={ready ? t('panel.fieldGuide') : t('panel.tab.creatures')} onClose={onClose}>
      {ready && (
        <div className="menu-cols guide">
          <div className="guide-met menu-scroll">
            {pup && <PupRow pup={pup} onRename={rename} />}
            {starterOffered(guide, squad) && <StarterChoice onChosen={onClose} />}
            <section>
              <div className="guide-head">
                <div role="tablist" className="guide-elements">
                  <button type="button" role="tab" aria-selected={mine} aria-label={t('squad.tab')} data-testid="field-guide-squad" className="aspect-tab text-accent-raise" onClick={() => open(SQUAD_TAB)}>
                    <Icon name="paw" size={24} /><span>{t('squad.tab')}</span>
                  </button>
                  {ELEMENTS.map((el) => (
                    <button key={el} type="button" role="tab" aria-selected={el === element} aria-label={t(`element.${el}`)} data-testid={`field-guide-element-${el}`} className={`aspect-tab ${ELEMENT_TEXT[el]}`} onClick={() => open(el)}>
                      <Icon name={el} size={24} /><span>{t(`element.${el}`)}</span>
                    </button>
                  ))}
                  <button type="button" role="tab" aria-selected={fish} aria-label={t('fish.tab')} data-testid="field-guide-fish" className="aspect-tab text-info" onClick={() => open(FISH_TAB)}>
                    <Icon name="fish" size={24} /><span>{t('fish.tab')}</span>
                  </button>
                </div>
                {mine ? <SquadCount /> : fish ? <FishCount /> : <span className="menu-key" data-testid="field-guide-count">{t('fieldGuide.count', { seen: guide.seen.length, bound: guide.bound.length, total: CREATURE_DEFS.length })}{guide.starlit.length > 0 && ` \u00B7 ${t('fieldGuide.starlit.count', { n: guide.starlit.length })}`}</span>}
              </div>
              {mine ? <SquadGrid picked={picked} onPick={setPicked} /> : fish ? <FishGrid picked={picked} onPick={setPicked} /> : <div className="guide-grid">
                {shown.map((d) => {
                  const state = guideState(guide, d.id);
                  const name = state === 'unseen' ? t('fieldGuide.unseen') : t(`mob.${d.id}.one`);
                  return (
                    <button key={d.id} type="button" className="bag-item guide-card" data-testid={`field-guide-card-${d.id}`} data-state={state} aria-label={name} aria-pressed={d.id === current.id} onClick={() => setPicked(d.id)}>
                      <Slot selected={d.id === current.id}><Portrait id={d.id} shadow={state === 'unseen'} size={84} /></Slot>
                      <span className="build-name">{state === 'unseen' ? '?' : name}</span>
                      {guide.starlit.includes(d.id) ? <Icon name="star" size={18} className="guide-bound text-accent" /> : state === 'bound' && <Icon name="check" size={18} className="guide-bound text-success" />}
                    </button>
                  );
                })}
              </div>}
            </section>
          </div>
          <div className="menu-col guide-side">
            {mine ? <SquadLook picked={picked} onPick={setPicked} onDone={onClose} /> : fish ? <FishLook picked={picked} /> : <Detail key={current.id} def={current} state={guideState(guide, current.id)} starlit={guide.starlit.includes(current.id)} />}
            {!fish && <p className="menu-key">{t('panel.footer.fieldGuide', { key: keyName('X') })}</p>}
          </div>
        </div>
      )}
    </MenuPage>
  );
});
