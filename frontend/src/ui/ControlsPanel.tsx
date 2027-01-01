import React, { useEffect, useState } from 'react';
import { secondKeys } from '../input/secondHands.ts';
import { Button, Icon, Key } from './primitives/index.ts';
import { ONBOARDING_TIPS } from '../game/onboardingTips.ts';
import { KEY_MAP, KEY_GROUPS, KEY_GROUP_LABEL_KEYS, laysOn, type KeyRow } from '../game/keyMap.ts';
import { hasPower, type TravelPower } from '../travel/powers.ts';
import { useT, type Line } from '../i18n/i18n.ts';
import type { IconName } from './primitives/Icon.tsx';
import { askKey, bindsNow, keyCap, lay, layAllBack, useBinds } from '../input/bindings.ts';
import { padForKey, usePad } from '../input/pad.ts';
import { isTouchDevice } from '../input/touchDevice.ts';
import { useView, type View } from '../fight/viewPick.ts';
import { viewIcon } from './viewChoice.tsx';
import { MenuPage, Heading } from './menu/MenuPage.jsx';

// The controls page: every row of KEY_MAP a player is taught, or on a touch device the buttons on the screen. On a
// keyboard each key is a button: press it, then the key it should be (input/bindings.ts).

/** What the touch overlay draws (ui/TouchControlsSurface.jsx, ui/touch), in the same groups. */
const touchRows = (view: View): readonly (readonly [Line, readonly (readonly [IconName, Line, TravelPower?])[]])[] => [
  ['controls.group.move', [['run', 'touch.stick'], ['eye', 'touch.look'], ['jump', 'a11y.jump'], ['dodge', 'controls.dodge'], ['kite', 'controls.glide', 'glider'], ['hook', 'controls.hook', 'hook']]],
  ['controls.group.combat', [['sword', 'controls.attack'], ['shield', 'touch.guard'], ['fire', 'controls.cast'], ['book', 'touch.elements'], ['cube', 'a11y.place'], ['potion', 'touch.drink'], [viewIcon(view), 'controls.view']]],
  ['controls.group.aspects', [['ember', 'controls.awaken'], ['tether', 'touch.bind']]],
  ['controls.group.panels', [['backpack', 'touch.tray'], ['talk', 'controls.talk'], ['pause', 'controls.pause']]],
];

type Asks = { asks: string | null; ask: (code: string | null) => void };
/** The keys of a row, each a button that asks for another. What the player cannot move, the mouse and Esc, is only shown. */
function Keys({ row, asks, ask }: { row: KeyRow } & Asks) {
  const t = useT(), binds = useBinds(), own = laysOn(row);
  if (!own.length) return <Key>{row.key}</Key>;
  return <span className="control-keys">{own.map(([code, what]) => {
    const key = keyCap(binds[code] ?? code);
    return <button key={code} type="button" className="keycap control-key" data-asks={asks === code || undefined} data-moved={code in binds || undefined} data-testid={`key-${code}`}
      aria-label={t('keys.change', { what: t(what), key })} onClick={() => ask(asks === code ? null : code)}>{asks === code ? '\u2026' : key}</button>;
  })}</span>;
}

/** What the page says about changing keys, over the list, and the way back to the first ones. The next key pressed is the answer to the one that asks. */
function KeyWords({ asks, ask }: Asks) {
  const t = useT(), binds = useBinds();
  const [done, say] = useState(''), [shut, setShut] = useState(false);
  useEffect(() => {
    if (!asks) return undefined;
    say('');
    setShut(false);
    return askKey((pressed) => {
      const key = keyCap(bindsNow()[asks] ?? asks), did = pressed ? lay(asks, pressed) : 'same';
      if (did === 'shut') { setShut(true); return; }
      if (did !== 'same') say(t(did === 'swapped' ? 'keys.swapped' : 'keys.now', { key, to: keyCap(bindsNow()[asks] ?? asks) }));
      ask(null);
    });
  }, [asks, ask, t]);
  const says = asks ? t(shut ? 'keys.shut' : 'keys.press', { key: keyCap(binds[asks] ?? asks) }) : done || t('keys.how');
  return (
    <div className="control-say">
      <p role="status" data-testid="keys-say">{says}</p>
      {Object.keys(binds).length > 0 && <Button variant="secondary" size="sm" className="min-h-[40px]" data-testid="keys-back" onClick={() => { ask(null); layAllBack(); say(t('keys.areBack')); }}>{t('keys.back')}</Button>}
    </div>
  );
}

export const ControlsPanel = ({ onClose }: { onClose: () => void }) => {
  const t = useT();
  const pad = usePad(), view = useView(), glass = isTouchDevice() && !pad;
  const [asks, ask] = useState<string | null>(null);
  const keys = !pad && !glass;
  return (
    <MenuPage testId="controls-panel" label={t('panel.controls')} onClose={onClose} fromSettings>
      {keys && <KeyWords asks={asks} ask={ask} />}
      <div className="menu-scroll controls" data-testid="controls-list">
        <section className="controls-how" data-testid="controls-how">{ONBOARDING_TIPS.map(({ text }) => <p key={text}>{t(text)}</p>)}</section>
        {glass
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
                <div key={r.key} data-controls-key={r.key} className="control"><span>{keys ? <Keys row={r} asks={asks} ask={ask} /> : <Key>{r.key}</Key>}</span><span>{t(r.labelKey, secondKeys())}</span></div>
              ))}
            </section>
          ))}
      </div>
    </MenuPage>
  );
};
