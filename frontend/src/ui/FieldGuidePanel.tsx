import React, { useEffect, useMemo, useState } from 'react';
import { Panel, Icon, Button, Slot } from './primitives/index.ts';
import { MenuPage, Heading } from './menu/MenuPage.jsx';
import { useT } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { CREATURE_DEFS, type CreatureDef } from '../game/creatureRoster.ts';
import type { CreatureId } from '../game/creatureIds.ts';
import type { Element, GameState } from '../store/gameState.ts';
import { CREATURES } from '../game/creatures.ts';
import { creaturePortrait } from '../game/creatureShape.ts';
import { guideState, starterOffered } from '../game/fieldGuide.ts';
import { lineKey, type Legend } from '../i18n/creatureStrings.ts';
import { loadCreatures } from '../creatures/creatureLoader.ts';
import { FishCount, FishGrid, FishLook } from '../fishing/FishPage.tsx';
import { adoptCreature } from '../world/squadPersistence.ts';

// The Journal's Creatures tab: the roster as a field guide. A creature the world has not shown the player is a shadow
// with no name; a seen one has its name, portrait and story; a bound one is marked so. An on-demand panel, so it rides
// the lazy panel chunk (ui/panels/lazyPanels.js). Its words come with the creature chunk (creatures/creatureChunk.js),
// which it fetches on open in case the world has not brought it yet.
const ELEMENTS: readonly Element[] = ['fire', 'ice', 'lightning', 'arcane'];
const FISH_TAB = 'fish'; // beside the elements: what the player has pulled out of the water
const ELEMENT_TEXT: Readonly<Record<Element, string>> = { fire: 'text-spell-fire', ice: 'text-spell-ice', lightning: 'text-spell-lightning', arcane: 'text-spell-arcane' };

// Each creature's portrait, drawn once for the session: the roster does not change while it runs.
const PORTRAITS = new Map<CreatureId, ReturnType<typeof creaturePortrait>>();
const portraitOf = (def: CreatureDef) => {
  let p = PORTRAITS.get(def.id);
  if (!p) PORTRAITS.set(def.id, (p = creaturePortrait(def)));
  return p;
};

function Portrait({ def, shadow = false, size }: { def: CreatureDef; shadow?: boolean; size: number }) {
  const { viewBox, faces } = portraitOf(def);
  return (
    <svg viewBox={viewBox} width={size} height={size} aria-hidden="true" className={shadow ? 'opacity-60' : undefined}>
      {faces.map((f, i) => {
        const fill = shadow ? 'rgb(var(--ui-line))' : f.fill;
        return <polygon key={i} points={f.points} fill={fill} stroke={fill} strokeWidth="0.006" strokeLinejoin="round" />;
      })}
    </svg>
  );
}

/** The creature looked at. One not yet met keeps its secret: a shadow, and how to find it. */
function Detail({ def, state }: { def: CreatureDef; state: ReturnType<typeof guideState> }) {
  const t = useT();
  const c = CREATURES[def.id];
  const lands = t(`fieldGuide.lands.${c.element}`);
  const where = c.legend ? t('fieldGuide.whereNight', { lands }) : t('fieldGuide.where', { lands });
  const met = state !== 'unseen';
  const next = c.evolvesTo ? t('fieldGuide.evolves', { name: t(`mob.${c.evolvesTo}.one`), n: c.evolveWins ?? 0 })
    : c.legend ? t('fieldGuide.legendary') : t('fieldGuide.final');
  return (
    <Panel variant="base" className="look creature-look" data-testid="field-guide-detail">
      <div className={`look-art ${ELEMENT_TEXT[c.element]}`}><Portrait def={def} shadow={!met} size={210} /></div>
      <div className="look-name">{met ? t(`mob.${def.id}.one`) : t('fieldGuide.unseen')}</div>
      <div className={`look-kind ${ELEMENT_TEXT[c.element]}`}><Icon name={c.element} size={18} />{t(`element.${c.element}`)}{met && ` \u00B7 ${c.legend ? t(`creature.${def.id as Legend}.title`) : `${t(lineKey(c.line))} \u00B7 ${t('fieldGuide.stage', { n: c.stage })}`}`}</div>
      {met && <p className="look-text">{t(`creature.${def.id}.blurb`)}</p>}
      <p className="look-text text-text-muted">{where}</p>
      {met && <>
        <p className="look-text text-text-muted">{next}</p>
        <p className="look-text text-accent-raise" data-testid="field-guide-skill">{t('fieldGuide.skill', { skill: t(`creature.${def.id}.skill`) })}</p>
      </>}
      {state === 'bound' && <div className="look-kind text-success"><Icon name="check" size={18} />{t('fieldGuide.bound')}</div>}
    </Panel>
  );
}

// The four first stages a world with no creature yet is offered (game/fieldGuide.js starterOffered), one of each element.
const STARTERS = CREATURE_DEFS.filter((d) => d.starter);

function StarterChoice({ onChosen }: { onChosen: () => void }) {
  const t = useT();
  const choose = (id: CreatureId) => {
    if (!adoptCreature(useGameStore, id)) return;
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
              <Portrait def={d} size={112} />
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
  const [element, setElement] = useState<Element | typeof FISH_TAB>('fire');
  const fish = element === FISH_TAB;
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
                  {ELEMENTS.map((el) => (
                    <button key={el} type="button" role="tab" aria-selected={el === element} aria-label={t(`element.${el}`)} data-testid={`field-guide-element-${el}`} className={`aspect-tab ${ELEMENT_TEXT[el]}`} onClick={() => { setElement(el); setPicked(null); }}>
                      <Icon name={el} size={24} /><span>{t(`element.${el}`)}</span>
                    </button>
                  ))}
                  <button type="button" role="tab" aria-selected={fish} aria-label={t('fish.tab')} data-testid="field-guide-fish" className="aspect-tab text-info" onClick={() => { setElement(FISH_TAB); setPicked(null); }}>
                    <Icon name="fish" size={24} /><span>{t('fish.tab')}</span>
                  </button>
                </div>
                {fish ? <FishCount /> : <span className="menu-key" data-testid="field-guide-count">{t('fieldGuide.count', { seen: guide.seen.length, bound: guide.bound.length, total: CREATURE_DEFS.length })}</span>}
              </div>
              {fish ? <FishGrid picked={picked} onPick={setPicked} /> : <div className="guide-grid">
                {shown.map((d) => {
                  const state = guideState(guide, d.id);
                  const name = state === 'unseen' ? t('fieldGuide.unseen') : t(`mob.${d.id}.one`);
                  return (
                    <button key={d.id} type="button" className="bag-item guide-card" data-testid={`field-guide-card-${d.id}`} data-state={state} aria-label={name} aria-pressed={d.id === current.id} onClick={() => setPicked(d.id)}>
                      <Slot selected={d.id === current.id}><Portrait def={d} shadow={state === 'unseen'} size={84} /></Slot>
                      <span className="build-name">{state === 'unseen' ? '?' : name}</span>
                      {state === 'bound' && <Icon name="check" size={18} className="guide-bound text-success" />}
                    </button>
                  );
                })}
              </div>}
            </section>
          </div>
          <div className="menu-col guide-side">
            {fish ? <FishLook picked={picked} /> : <Detail def={current} state={guideState(guide, current.id)} />}
            {!fish && <p className="menu-key">{t('panel.footer.fieldGuide')}</p>}
          </div>
        </div>
      )}
    </MenuPage>
  );
});
