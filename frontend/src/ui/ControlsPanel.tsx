import React from 'react';
import { Icon, Key } from './primitives/index.ts';
import { KEY_MAP, KEY_GROUPS, KEY_GROUP_LABEL_KEYS } from '../game/keyMap.ts';
import { hasPower, type TravelPower } from '../travel/powers.ts';
import { useT, type Line } from '../i18n/i18n.ts';
import type { IconName } from './primitives/Icon.tsx';
import { padForKey, usePad } from '../input/pad.ts';
import { isTouchDevice } from '../input/touchDevice.ts';
import { useView, type View } from '../fight/viewPick.ts';
import { viewIcon } from './viewChoice.tsx';
import { MenuPage, Heading } from './menu/MenuPage.jsx';

// The controls page H opens: every KEY_MAP row a player is taught (the binding single source of truth), in KEY_GROUPS
// order, or on a touch device the buttons on the screen. The first-run card is ui/CombatInstructions.jsx's.

/** What the touch overlay draws (ui/TouchControlsSurface.jsx, ui/touch), in the same groups. */
const touchRows = (view: View): readonly (readonly [Line, readonly (readonly [IconName, Line, TravelPower?])[]])[] => [
  ['controls.group.move', [['run', 'touch.stick'], ['eye', 'touch.look'], ['jump', 'a11y.jump'], ['dodge', 'controls.dodge'], ['kite', 'controls.glide', 'glider'], ['hook', 'controls.hook', 'hook']]],
  ['controls.group.combat', [['sword', 'controls.attack'], ['shield', 'touch.guard'], ['fire', 'controls.cast'], ['book', 'touch.elements'], ['cube', 'a11y.place'], ['potion', 'touch.drink'], [viewIcon(view), 'controls.view']]],
  ['controls.group.aspects', [['ember', 'controls.awaken'], ['tether', 'touch.bind']]],
  ['controls.group.panels', [['backpack', 'touch.tray'], ['talk', 'controls.talk'], ['pause', 'controls.pause']]],
];

export const ControlsPanel = ({ onClose, onBack }: { onClose: () => void; onBack?: () => void }) => {
  const t = useT();
  const pad = usePad(), view = useView();
  return (
    <MenuPage testId="controls-panel" label={t('panel.controls')} onClose={onClose} onBack={onBack}>
      <div className="menu-scroll controls" data-testid="controls-list">
        {isTouchDevice() && !pad
          ? touchRows(view).map(([group, rows]) => (
            <section key={group}>
              <Heading>{t(group)}</Heading>
              {rows.filter(([, , power]) => !power || hasPower(power)).map(([icon, label]) => <div key={label} className="control"><span className="control-touch"><Icon name={icon} size={22} /></span><span>{t(label)}</span></div>)}
            </section>
          ))
          : KEY_GROUPS.map((group) => ({ group, rows: KEY_MAP.filter((r) => r.group === group && !r.panelHide && (!pad || padForKey(r.key)) && (!r.power || hasPower(r.power))) })).filter(({ rows }) => rows.length > 0).map(({ group, rows }) => (
            <section key={group} data-controls-group={group}>
              <Heading>{t(KEY_GROUP_LABEL_KEYS[group])}</Heading>
              {rows.map((r) => (
                <div key={r.key} data-controls-key={r.key} className="control"><span><Key>{r.key}</Key></span><span>{t(pad && r.padKey || r.labelKey)}</span></div>
              ))}
            </section>
          ))}
      </div>
    </MenuPage>
  );
};
