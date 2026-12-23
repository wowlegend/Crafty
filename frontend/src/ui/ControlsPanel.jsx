import React from 'react';
import { Icon, Key } from './primitives/index.ts';
import { KEY_MAP, KEY_GROUPS, KEY_GROUP_LABEL_KEYS } from '../game/keyMap.js';
import { hasPower } from '../travel/powers.js';
import { useT } from '../i18n/i18n.ts';
import { isTouchDevice } from '../input/touchDevice';
import { MenuPage, Heading } from './menu/MenuPage.jsx';

// The controls page H opens: every KEY_MAP row a player is taught (the binding single source of truth), in KEY_GROUPS
// order, or on a touch device the buttons on the screen. The first-run card is ui/CombatInstructions.jsx's.

const MOUSE = { LMB: 'mouse-left', RMB: 'mouse-right' };
/** What the touch overlay draws (ui/TouchControlsSurface.jsx), in the same groups. */
const TOUCH = [
  ['controls.group.move', [['run', 'touch.stick'], ['eye', 'touch.look'], ['jump', 'a11y.jump'], ['dodge', 'controls.dodge'], ['kite', 'controls.glide', 'glider'], ['hook', 'controls.hook', 'hook']]],
  ['controls.group.combat', [['sword', 'controls.attack'], ['fire', 'controls.cast'], ['book', 'controls.spell']]],
  ['controls.group.aspects', [['ember', 'touch.aspects']]],
  ['controls.group.panels', [['backpack', 'touch.tray'], ['talk', 'controls.talk'], ['pause', 'controls.pause']]],
];

export const ControlsPanel = ({ onClose, onBack }) => {
  const t = useT();
  return (
    <MenuPage testId="controls-panel" label={t('panel.controls')} onClose={onClose} onBack={onBack}>
      <div className="menu-scroll controls" data-testid="controls-list">
        {isTouchDevice()
          ? /** @type {[string, string[][]][]} */ (TOUCH).map(([group, rows]) => (
            <section key={group}>
              <Heading>{t(group)}</Heading>
              {rows.filter(([, , power]) => !power || hasPower(power)).map(([icon, label]) => <div key={label} className="control"><span className="control-touch"><Icon name={icon} size={22} /></span><span>{t(label)}</span></div>)}
            </section>
          ))
          : KEY_GROUPS.map((group) => (
            <section key={group} data-controls-group={group}>
              <Heading>{t(KEY_GROUP_LABEL_KEYS[group])}</Heading>
              {KEY_MAP.filter((r) => r.group === group && !r.panelHide && (!r.power || hasPower(r.power))).map((r) => (
                <div key={r.key} data-controls-key={r.key} className="control">
                  <span>{MOUSE[r.key] ? <Icon name={MOUSE[r.key]} size={28} /> : <Key>{r.key}</Key>}</span><span>{t(r.labelKey)}</span>
                </div>
              ))}
            </section>
          ))}
      </div>
    </MenuPage>
  );
};
