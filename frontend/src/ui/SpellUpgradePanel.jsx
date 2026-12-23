// The Talents page (Character's third tab): the four Aspect trees side by side, or one at a time where the screen is narrow,
// and beside them the talent looked at, with the one button that takes it. game/talentTree.js decides what may be taken; the
// page never works the rules out for itself.
import React, { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../store/useGameStore';
import { useT } from '../i18n/i18n.js';
import { isTouchDevice } from '../input/touchDevice';
import { Button, Icon, Key, Panel } from './primitives/index.js';
import { MenuPage } from './menu/MenuPage.jsx';
import { ASPECT_TREES, canUnlockTalent, talentBlockedBy } from '../game/talentTree.js';
import { GRAB_COST, IMBUE_COST, ROAR_COST, SNARE_COST } from '../game/ember.js';
import { KEY_MAP } from '../game/keyMap.js';

/** How long a first respec press stays armed before it quietly disarms. */
export const RESPEC_ARM_MS = 3000;

const ASPECT = {
  voidhand: { verb: 'grab', icon: 'grab', tone: 'text-stat-atk', cost: GRAB_COST },
  wildheart: { verb: 'roar', icon: 'paw', tone: 'text-stat-spd', cost: ROAR_COST },
  soulbind: { verb: 'snare', icon: 'tether', tone: 'text-stat-def', cost: SNARE_COST },
  elemancer: { verb: 'imbue', icon: 'imbue', tone: 'text-spell-arcane', cost: IMBUE_COST },
};
const ICON = {
  voidhand_grasp: 'grab', voidhand_twin: 'hand', voidhand_reach: 'strength', voidhand_singularity: 'impact', voidhand_horizon: 'moon',
  wildheart_roar: 'paw', wildheart_endurance: 'health', wildheart_apex: 'crown', wildheart_untamed: 'leaf',
  soulbind_snare: 'tether', soulbind_wide: 'eye', soulbind_pack: 'footprints', soulbind_communion: 'sparkles', soulbind_bulwark: 'shield',
  elemancer_imbue: 'imbue', elemancer_chain: 'lightning', elemancer_conflux: 'globe', elemancer_wildfire: 'fire',
};

/** Where each node stands in its column, in hundredths: a row for each step from the root, a row's nodes spread across. */
const PLACES = Object.fromEntries(ASPECT_TREES.map(({ aspect, nodes }) => {
  const step = (n) => (n.prereq ? 1 + step(nodes.find((p) => p.id === n.prereq)) : 0);
  return [aspect, Object.fromEntries(nodes.map((n) => {
    const row = nodes.filter((o) => step(o) === step(n));
    return [n.id, { x: ((row.indexOf(n) * 2 + 1) / (row.length * 2)) * 100, row: step(n) }];
  }))];
}));
const ROW_AT = [0, 36, 72]; // the top of each row, in hundredths of the tree's height

const nameOf = (t, id) => t(`talent.${id}`);

function Tree({ tree, ranks, points, look, onLook }) {
  const t = useT();
  const at = PLACES[tree.aspect];
  return (
    <div className="tree">
      {[1, 2].map((row) => (
        // from under the names of the row above to the top of this row's runes, so a line never strikes a name
        <svg key={row} className="tree-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden style={{ top: `${ROW_AT[row - 1]}%`, height: `calc(${ROW_AT[row] - ROW_AT[row - 1]}% - var(--node-h))` }}>
          {tree.nodes.filter((n) => at[n.id].row === row).map((n) => <path key={n.id} d={`M${at[n.prereq].x} 0 L${at[n.id].x} 100`} data-lit={(ranks[n.id] || 0) > 0} />)}
        </svg>
      ))}
      {tree.nodes.map((n) => {
        const rank = ranks[n.id] || 0;
        const state = rank > 0 ? 'taken' : canUnlockTalent(n.id, ranks, points) ? 'ready' : talentBlockedBy(n.id, ranks) || (n.prereq && !ranks[n.prereq]) ? 'shut' : 'open';
        return (
          <button key={n.id} type="button" className="node" data-testid={`talent-node-${n.id}`} data-state={state} aria-pressed={look === n.id}
            aria-label={`${nameOf(t, n.id)}, ${t('talent.rank', { n: rank, max: n.limit })}`} style={{ left: `${at[n.id].x}%`, top: `${ROW_AT[at[n.id].row]}%`, width: at[n.id].x === 50 ? '100%' : '50%' }}
            onFocus={() => onLook(n.id)} onClick={() => onLook(n.id)}>
            <span className="node-rune"><Icon name={ICON[n.id]} size={30} /></span>
            <span className="node-ranks" aria-hidden>{Array.from({ length: n.limit }, (_, i) => <i key={i} data-on={i < rank} />)}</span>
            <b>{nameOf(t, n.id)}</b>
          </button>
        );
      })}
      {tree.nodes.some((n) => n.excludes) && <span className="tree-or" style={{ top: `${ROW_AT[2]}%` }} aria-hidden>{t('talent.or')}</span>}
    </div>
  );
}

/** The talent looked at: what it does, what stands in its way, and the button that takes it. */
function Look({ node, aspect, ranks, points, onTake }) {
  const t = useT();
  const rank = ranks[node.id] || 0;
  const rival = talentBlockedBy(node.id, ranks);
  const waits = node.prereq && !ranks[node.prereq];
  const { tone, cost, verb } = ASPECT[aspect];
  return (
    <Panel variant="base" className="look" data-testid="talent-look">
      <div className={`look-art ${tone}`}><Icon name={ICON[node.id]} size={72} /></div>
      <div className="look-name">{nameOf(t, node.id)}</div>
      <div className={`look-kind ${tone}`}>{t(`aspect.${aspect}`)}{node.limit > 1 && ` \u00B7 ${t('talent.rank', { n: rank, max: node.limit })}`}</div>
      <p className="look-text">{t(`talent.${node.id}.what`, { n: node.mod?.add })}</p>
      {!node.prereq && <p className="look-text talent-cost"><Icon name="ember" size={18} />{t(verb === 'roar' ? 'talent.costAll' : 'talent.cost', { n: cost })}</p>}
      {node.excludes && !rival && !rank && <p className="look-text text-text-muted">{t('talent.either', { name: nameOf(t, node.excludes) })}</p>}
      {rival && <p className="look-text text-warn" data-testid={`talent-excluded-${node.id}`}>{t('talent.excludedBy', { name: nameOf(t, rival) })}</p>}
      {waits && <p className="look-text text-warn">{t('talent.needs', { name: nameOf(t, node.prereq) })}</p>}
      {rank >= node.limit ? <p className="look-kind text-accent-raise"><Icon name="check" size={18} />{t('talent.full')}</p>
        : !waits && !rival && <Button size="lg" className="w-full" disabled={!canUnlockTalent(node.id, ranks, points)} onClick={() => onTake(node.id)} data-testid={`talent-take-${node.id}`}>{t(rank ? 'talent.more' : 'talent.take')}</Button>}
    </Panel>
  );
}

export const SpellUpgradePanel = React.memo(({ onClose }) => {
  const t = useT();
  const { points, ranks, spend, respec } = useGameStore(useShallow((s) => ({ points: s.talentPoints || 0, ranks: s.unlockedTalents ?? {}, spend: s.spendTalentPoint, respec: s.respecTalentPoints })));
  // It opens on what can be taken now, so a level's point is one press from spent.
  const [look, setLook] = useState(() => {
    const all = ASPECT_TREES.flatMap((tree) => tree.nodes);
    return (all.find((n) => canUnlockTalent(n.id, ranks, points)) ?? all[0]).id;
  });
  const tree = ASPECT_TREES.find((a) => a.nodes.some((n) => n.id === look));
  const spent = Object.values(ranks).reduce((n, v) => n + (v || 0), 0);
  // Taking every point back wipes the whole build, so it takes two presses; the first quietly disarms, so a stray one is
  // never cashed by an unrelated later one.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return undefined;
    const id = setTimeout(() => setArmed(false), RESPEC_ARM_MS);
    return () => clearTimeout(id);
  }, [armed]);
  const touch = isTouchDevice();
  return (
    <MenuPage testId="progression-panel" label={t('panel.tab.talents')} onClose={onClose}>
      <div className="menu-cols talents">
        <div className="aspect-tabs" role="tablist">
          {ASPECT_TREES.map((a) => (
            <button key={a.aspect} type="button" role="tab" className={`aspect-tab ${ASPECT[a.aspect].tone}`} aria-selected={a === tree} aria-label={t(`aspect.${a.aspect}`)} data-testid={`aspect-tab-${a.aspect}`} onClick={() => setLook(a.nodes[0].id)}>
              <Icon name={ASPECT[a.aspect].icon} size={26} /><span>{t(`aspect.${a.aspect}`)}</span>
            </button>
          ))}
        </div>
        <div className="trees menu-scroll">
          {ASPECT_TREES.map((a) => {
            const { tone, icon, verb } = ASPECT[a.aspect];
            const key = KEY_MAP.find((r) => r.verb === verb).key;
            return (
              <section key={a.aspect} className={`aspect ${tone}`} data-shown={a === tree} data-testid={`aspect-${a.aspect}`}>
                <h3><Icon name={icon} size={24} />{t(`aspect.${a.aspect}`)}{!touch && <Key>{key}</Key>}</h3>
                <p>{t(`aspect.${a.aspect}.${touch ? 'touch' : 'how'}`, { key })}</p>
                <Tree tree={a} ranks={ranks} points={points} look={look} onLook={setLook} />
              </section>
            );
          })}
        </div>
        <div className="menu-col talent-side">
          <div className="talent-points"><b data-testid="talent-points" data-any={points > 0}>{points}</b><span>{t(points ? 'talent.points' : 'talent.none')}</span></div>
          <Look key={look} node={tree.nodes.find((n) => n.id === look)} aspect={tree.aspect} ranks={ranks} points={points} onTake={spend} />
          <Button variant={armed ? 'danger' : 'ghost'} data-testid="talent-respec" disabled={spent === 0} data-armed={armed ? 'true' : 'false'} className="talent-respec"
            onClick={() => { if (!armed) { setArmed(true); return; } setArmed(false); respec?.(); }}>{armed ? t('talent.respecConfirm', { n: spent }) : t('talent.respec')}</Button>
        </div>
      </div>
    </MenuPage>
  );
});
