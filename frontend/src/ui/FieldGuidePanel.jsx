import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Panel, Icon, Button } from './primitives/index.js';
import { useT } from '../i18n/i18n.js';
import { useGameStore } from '../store/useGameStore.jsx';
import { CREATURE_DEFS } from '../game/creatureRoster.js';
import { CREATURES } from '../game/creatures.js';
import { creaturePortrait } from '../game/creatureShape.js';
import { guideState, starterOffered } from '../game/fieldGuide.js';
import { lineKey } from '../i18n/creatureStrings.js';
import { loadCreatures } from '../creatures/creatureLoader.js';
import { FishPage } from '../fishing/FishPage.jsx';
import { adoptCreature } from '../world/squadPersistence.js';

// The Journal's Creatures tab: the roster as a field guide. A creature the world has not shown the player is a shadow
// with no name; a seen one has its name, portrait and story; a bound one is marked so. An on-demand panel, so it rides
// the lazy panel chunk (ui/panels/lazyPanels.js). Its words come with the creature chunk (creatures/creatureChunk.js),
// which it fetches on open in case the world has not brought it yet; until then it shows only its close button.
const ELEMENTS = ['fire', 'ice', 'lightning', 'arcane'];
const FISH_TAB = 'fish'; // beside the elements: what the player has pulled out of the water
const ELEMENT_TEXT = { fire: 'text-spell-fire', ice: 'text-spell-ice', lightning: 'text-spell-lightning', arcane: 'text-spell-arcane' };

// Each creature's portrait, drawn once for the session: the roster does not change while it runs.
const PORTRAITS = new Map();
const portraitOf = (def) => {
  let p = PORTRAITS.get(def.id);
  if (!p) PORTRAITS.set(def.id, (p = creaturePortrait(def)));
  return p;
};

function Portrait({ def, shadow, size }) {
  const { viewBox, faces } = portraitOf(def);
  return (
    <svg viewBox={viewBox} width={size} height={size} aria-hidden="true" className={shadow ? 'opacity-40' : undefined}>
      {faces.map((f, i) => {
        const fill = shadow ? '#141018' : f.fill;
        return <polygon key={i} points={f.points} fill={fill} stroke={fill} strokeWidth="0.006" strokeLinejoin="round" />;
      })}
    </svg>
  );
}

function Detail({ def, state, t }) {
  const c = CREATURES[def.id];
  if (state === 'unseen') {
    return <div className="text-text-muted text-sm text-center py-4">{t('fieldGuide.unseen')}</div>;
  }
  const lands = t(`fieldGuide.lands.${c.element}`);
  const where = c.legend ? t('fieldGuide.whereNight', { lands }) : t('fieldGuide.where', { lands });
  const next = c.evolvesTo ? t('fieldGuide.evolves', { name: t(`mob.${c.evolvesTo}.one`), n: c.evolveWins })
    : c.legend ? t('fieldGuide.legendary') : t('fieldGuide.final');
  return (
    <div className="flex gap-4 items-start">
      <div className="flex-none bg-slot rounded-md border-chrome border-ink p-1"><Portrait def={def} size={112} /></div>
      <div className="min-w-0 flex flex-col gap-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-display text-xl text-text">{t(`mob.${def.id}.one`)}</span>
          {state === 'bound' && <span className="text-[10px] uppercase tracking-widest bg-accent text-text-inverse px-1.5 py-0.5 rounded-sm">{t('fieldGuide.bound')}</span>}
        </div>
        <div className={`text-[11px] uppercase tracking-wider ${ELEMENT_TEXT[c.element]}`}>
          {t(`element.${c.element}`)} · {c.legend ? t(`creature.${def.id}.title`) : `${t(lineKey(c.line))} · ${t('fieldGuide.stage', { n: c.stage })}`}
        </div>
        <div className="text-xs text-text-muted leading-snug">{t(`creature.${def.id}.blurb`)}</div>
        <div className="text-[11px] text-text-muted">{where}</div>
        <div className="text-[11px] text-text-muted">{next}</div>
        <div className="text-[11px] text-text" data-testid="field-guide-skill">{t('fieldGuide.skill', { skill: t(`creature.${def.id}.skill`) })}</div>
      </div>
    </div>
  );
}

// The four first stages a world with no creature yet is offered (game/fieldGuide.js starterOffered), one of each element.
const STARTERS = CREATURE_DEFS.filter((d) => d.starter);

function StarterChoice({ t, onChosen }) {
  const choose = (id) => {
    if (!adoptCreature(useGameStore, id)) return;
    const s = useGameStore.getState();
    s.noteCreatures?.([], [id]);
    s.addNotification?.(t('notice.starterJoined', { name: t(`mob.${id}.one`) }), 'success');
    onChosen();
  };
  return (
    <Panel variant="inset" bg="bg-slot" className="p-3 flex flex-col gap-3" data-testid="starter-choice">
      <div>
        <div className="font-display text-lg text-text">{t('starter.title')}</div>
        <div className="text-xs text-text-muted">{t('starter.hint')}</div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {STARTERS.map((d) => {
          const c = CREATURES[d.id];
          return (
            <div key={d.id} className="flex flex-col items-center gap-1 rounded-md border-chrome border-ink bg-panel-inset p-2" data-testid={`starter-${d.id}`}>
              <Portrait def={d} size={72} />
              <span className="font-display text-sm text-text">{t(`mob.${d.id}.one`)}</span>
              <span className={`text-[10px] uppercase tracking-wider ${ELEMENT_TEXT[c.element]}`}>{t(`element.${c.element}`)}</span>
              <span className="text-[10px] text-text-muted text-center leading-snug flex-1">{t(`creature.${d.id}.skill`)}</span>
              <Button size="sm" onClick={() => choose(d.id)} data-testid={`starter-choose-${d.id}`}>{t('starter.choose')}</Button>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

/** The storm pup the player keeps (pets/pup.ts): its name, how far it has grown, and a way to name it again. */
function PupRow({ pup, t, onRename }) {
  return (
    <Panel variant="inset" bg="bg-slot" className="p-3 flex items-center justify-between gap-3" data-testid="field-guide-pup">
      <div className="min-w-0">
        <div className="font-display text-lg text-text truncate">{pup.name || t('pup.unnamed')}</div>
        <div className="text-xs text-text-muted">{t(`pup.stage.${pup.stage}`)}</div>
      </div>
      <Button variant="secondary" size="sm" data-testid="field-guide-rename" onClick={onRename}>{pup.name ? t('pup.rename') : t('pup.name.title')}</Button>
    </Panel>
  );
}

export const FieldGuidePanel = React.memo(({ onClose }) => {
  const t = useT();
  useGameStore((s) => s.locale);
  const guide = useGameStore((s) => s.fieldGuide);
  const ready = useGameStore((s) => s.creaturesReady);
  const squad = useGameStore((s) => s.squad);
  const pup = useGameStore((s) => s.pup);
  const rename = () => { onClose(); useGameStore.getState().setShowPupName(true); };
  useEffect(() => { loadCreatures().catch(() => {}); }, []);
  const [element, setElement] = useState('fire');
  const shown = useMemo(() => CREATURE_DEFS.filter((d) => d.el === element), [element]);
  const [picked, setPicked] = useState(null);
  const current = shown.find((d) => d.id === picked) || shown.find((d) => guideState(guide, d.id) !== 'unseen') || shown[0];

  return (
    <Modal
      testId="field-guide-panel"
      label={t('panel.tab.creatures')}
      className="absolute inset-0 bg-ink/75 under-tabs grid place-items-center z-50 select-none animate-fade-in"
      onClose={onClose}
    >
      <Panel
        variant="raise"
        shadow="shadow-elev-xl"
        className="w-[600px] max-w-[95vw] max-h-full overflow-hidden p-0 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 bg-panel-raise border-b-chrome border-ink flex-none">
          <div className="flex items-center gap-3 min-w-0">
            <Icon name="eye" size={26} className="text-accent flex-none" />
            {ready && <span className="font-display text-xxl tracking-wide">{t('panel.fieldGuide')}</span>}
            {ready && (
              <span className="text-[11px] text-text-muted tabular-nums truncate" data-testid="field-guide-count">
                {t('fieldGuide.count', { seen: guide.seen.length, bound: guide.bound.length, total: CREATURE_DEFS.length })}
              </span>
            )}
          </div>
          <Button variant="ghost" size="icon" text="text-text-muted" aria-label={t('ui.close')} onClick={onClose} className="w-9 h-9">
            <Icon name="close" size={18} />
          </Button>
        </div>

        {ready && (<>
        <div role="tablist" className="flex flex-wrap gap-1 px-5 pt-4 flex-none">
          {ELEMENTS.map((el) => (
            <button key={el} type="button" role="tab" aria-selected={el === element} data-testid={`field-guide-element-${el}`}
              onClick={() => { setElement(el); setPicked(null); }}
              className={`flex items-center gap-1.5 font-display px-3 py-1.5 rounded-md border-chrome border-ink text-sm tracking-wide ${el === element ? 'bg-accent text-text-inverse' : 'bg-panel-inset text-text-muted'}`}>
              <Icon name={el} size={14} />
              {t(`element.${el}`)}
            </button>
          ))}
          <button type="button" role="tab" aria-selected={element === FISH_TAB} data-testid="field-guide-fish" onClick={() => setElement(FISH_TAB)}
            className={`font-display px-3 py-1.5 rounded-md border-chrome border-ink text-sm tracking-wide ${element === FISH_TAB ? 'bg-accent text-text-inverse' : 'bg-panel-inset text-text-muted'}`}>
            {t('fish.tab')}
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 flex flex-col gap-4">
          {element === FISH_TAB ? <FishPage /> : (<>
          {pup && <PupRow pup={pup} t={t} onRename={rename} />}
          {starterOffered(guide, squad) && <StarterChoice t={t} onChosen={onClose} />}
          <Panel variant="inset" bg="bg-slot" className="p-3" data-testid="field-guide-detail">
            <Detail def={current} state={guideState(guide, current.id)} t={t} />
          </Panel>
          <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
            {shown.map((d) => {
              const state = guideState(guide, d.id);
              const on = d.id === current.id;
              return (
                <button key={d.id} type="button" data-testid={`field-guide-card-${d.id}`} data-state={state}
                  aria-label={state === 'unseen' ? t('fieldGuide.unseen') : t(`mob.${d.id}.one`)} aria-pressed={on}
                  onClick={() => setPicked(d.id)}
                  className={`relative flex flex-col items-center rounded-md border-chrome p-1 ${on ? 'border-accent bg-panel-raise' : 'border-ink bg-panel-inset'}`}>
                  <Portrait def={d} shadow={state === 'unseen'} size={64} />
                  <span className="text-[10px] text-text-muted truncate w-full text-center">{state === 'unseen' ? '?' : t(`mob.${d.id}.one`)}</span>
                  {state === 'bound' && <Icon name="check" size={12} className="absolute top-1 right-1 text-success" />}
                </button>
              );
            })}
          </div>
          </>)}
        </div>

        <div className="text-[10px] text-text-muted uppercase tracking-widest text-center border-t-chrome border-ink px-5 py-2 bg-panel-inset flex-none">
          {t('panel.footer.fieldGuide')}
        </div>
        </>)}
      </Panel>
    </Modal>
  );
});
