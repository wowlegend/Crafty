import React, { useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT, type Line } from '../../i18n/i18n.ts';
import { Button, Icon, Slider, Toggle } from '../primitives/index.ts';
import type { IconName } from '../primitives/Icon.tsx';
import { switchWorld, tabNote } from '../../game/worldBoot.ts';
import { sessionStore } from '../../game/worldSwitch.ts';
import { replayOnboardingTips } from '../../game/onboardingTips.ts';
import { ViewRow } from '../viewChoice.tsx';
import { setView, useView } from '../../fight/viewPick.ts';
import { onGlass } from '../../input/hands.ts';
import { isTouchDevice } from '../../input/touchDevice.ts';
import { takePicture } from '../../render/snapshot.ts';
import { canFill, needsIcon, setFull, useIsFull } from '../../input/fullScreen.ts';
import { MenuPage, Heading } from './MenuPage.jsx';
import { HowItRan } from './HowItRan.tsx';

const Row = ({ name, what, children }: { name: string; what?: string; children: ReactNode }) => <div className="set-row"><b>{name}</b>{what && <small>{what}</small>}<div className="set-ctl">{children}</div></div>;

/** Up and down turned round, for each kind of hands that looks about here: a computer's mouse, a phone's or a tablet's glass, both on a laptop
 *  with a touch screen, and a controller, which goes with any. */
function InvertRow() {
  const t = useT();
  const invert = {
    mouse: [useGameStore((g) => g.invertMouse), useGameStore((g) => g.setInvertMouse)],
    touch: [useGameStore((g) => g.invertTouch), useGameStore((g) => g.setInvertTouch)],
    pad: [useGameStore((g) => g.invertPad), useGameStore((g) => g.setInvertPad)],
  } as const;
  const both = onGlass() !== null, glass = isTouchDevice();
  const hands = (['mouse', 'touch', 'pad'] as const).filter((h) => h === 'pad' || both || glass === (h === 'touch'));
  return (
    <div className="set-row set-row-wide" role="group" aria-label={t('set.invert')}>
      <b>{t('set.invert')}</b><small>{t('set.invert.what')}</small>
      <div className="set-ctl">{hands.map((h) => <span key={h} className="set-one">{t(`set.invert.${h}`)}<Toggle on={invert[h][0]} onChange={invert[h][1]} label={`${t('set.invert')}: ${t(`set.invert.${h}`)}`} data-testid={`invert-${h}`} /></span>)}</div>
    </div>
  );
}

/** Off to the speed test (speedTest/page.tsx), a page of its own; the way back from it is into the world this tab holds. A refusal (that
 *  world cannot be saved first) is said in the row: a notice would wait behind this page. */
function SpeedRow() {
  const t = useT();
  const [refused, setRefused] = useState<Line | null>(null);
  const go = () => { const r = switchWorld(tabNote, { getState: useGameStore.getState, storage: sessionStore(), reload: () => location.assign('/?speed') }); setRefused((r.refused as Line | undefined) ?? null); };
  return <>
    <Row name={t('set.speed')} what={t('set.speed.what')}><Button variant="secondary" size="sm" className="min-h-[40px]" onClick={go} data-testid="settings-speed">{t('set.speed.go')}</Button></Row>
    {refused && <p role="alert" className="flex items-center gap-2 text-danger" data-testid="speed-refused"><Icon name="warning" size={18} className="shrink-0" />{t(refused)}</p>}
  </>;
}

/** What Esc brings: the ways on from here at the left, the dials at the right. Each dial acts as it is turned. */
export const SettingsPanel = React.memo(({ onClose, showStats, setShowStats, onOpenWorldManager, onOpenCredits, onOpenControls, onOpenFriends, onOpenHomeScreen }: {
  onClose: () => void; showStats: boolean; setShowStats: (on: boolean) => void;
  onOpenWorldManager?: () => void; onOpenCredits?: () => void; onOpenControls?: () => void; onOpenFriends?: (() => void) | null; onOpenHomeScreen?: () => void;
}) => {
  const t = useT();
  const s = useGameStore(useShallow((g) => ({
    look: g.lookSensitivity ?? 1, setLook: g.setLookSensitivity, juice: g.juiceIntensity ?? 1, setJuice: g.setJuiceIntensity, cap: g.frameCap ?? 60, setCap: g.setFrameCap,
    sfx: g.sfxVolume ?? 1, setSfx: g.setSfxVolume, music: g.musicVolume ?? 1, setMusic: g.setMusicVolume, muted: g.masterMuted, setMuted: g.setMasterMuted,
    still: g.reducedMotion, setStill: g.setReducedMotion, locale: g.localeChoice, coming: g.localeChoice !== g.locale, setLocale: g.setLocale, playing: g.gameStarted, friends: g.withFriends,
  })));
  const view = useView(), full = useIsFull();
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const dial = (value: number, set: (to: number) => void, label: string, { min = 0, max = 1, step = 0.05, say = pct } = {}) => <>
    <Slider min={min} max={max} step={step} value={value} onChange={(e) => set(parseFloat(e.target.value))} aria-label={label} /><output>{say(value)}</output>
  </>;
  const link = (icon: IconName, label: string, onClick: () => void, testid: string) => <button type="button" className="cut lit-row flex items-center gap-3 px-4 min-h-[48px] font-display text-lg" onClick={onClick} data-testid={testid}><Icon name={icon} size={22} className="text-text-muted" />{label}</button>;
  return (
    <MenuPage testId="settings-panel" label={t('ui.settings')} onClose={onClose}>
      <div className="menu-cols settings">
        <div className="menu-col settings-links" style={{ gap: 8 }}>
          <Button variant="primary" size="lg" className="w-full" onClick={onClose} data-testid="settings-resume">{t(s.playing ? 'ui.resume' : 'set.back')}</Button>
          {s.playing && link('camera', t('controls.picture'), () => void takePicture(), 'settings-picture')}
          {onOpenControls && link('keyboard', t('panel.controls'), onOpenControls, 'settings-controls')}
          {s.playing && link('compass', t('set.howTo'), () => { onClose(); replayOnboardingTips(useGameStore.getState().addNotification); }, 'settings-how')}
          {onOpenFriends && link('heart', t('menu.friends'), onOpenFriends, 'settings-friends')}
          {onOpenWorldManager && link('globe', t('menu.worlds'), onOpenWorldManager, 'settings-worlds')}
          {onOpenCredits && link('scroll', t('credits.button'), onOpenCredits, 'settings-credits')}
        </div>
        <div className="menu-scroll settings-dials">
          <section>
            <Heading>{t('set.sound')}</Heading>
            <Row name={t('ui.music')}>{dial(s.music, s.setMusic, t('a11y.musicVolume'))}</Row>
            <Row name={t('panel.soundEffects')}>{dial(s.sfx, s.setSfx, t('a11y.soundEffects'))}</Row>
            <Row name={t('panel.muteAll')}><Toggle on={s.muted} onChange={s.setMuted} label={t('panel.muteAll')} /></Row>
          </section>
          <section>
            <Heading>{t('set.play')}</Heading>
            <Row name={t('panel.language')}>
              <div className="flex gap-2" role="group" aria-label={t('a11y.language')}>
                {[['en', 'English'], ['zh-CN', '\u4E2D\u6587']].map(([id, name]) => <Button key={id} variant="secondary" size="sm" className="min-h-[40px]" aria-pressed={s.locale === id} data-testid={`locale-${id}`} onClick={() => s.setLocale(id)}>{id === 'zh-CN' && s.coming ? <span role="status" className="animate-pulse">{t('ui.localeComing')}</span> : name}</Button>)}
              </div>
            </Row>
            <ViewRow view={view} onPick={setView} />
            <Row name={t('panel.lookSensitivity')}>{dial(s.look, s.setLook, t('a11y.lookSensitivity'), { min: 0.3, max: 2.5, step: 0.1, say: (v) => v.toFixed(1) })}</Row>
            <InvertRow />
            <Row name={t('panel.feedbackIntensity')} what={t('set.feedback.what')}>{dial(s.juice, s.setJuice, t('a11y.feedbackIntensity'))}</Row>
            <Row name={t('panel.reducedMotion')} what={t('set.motion.what')}><Toggle on={s.still} onChange={s.setStill} label={t('panel.reducedMotion')} /></Row>
          </section>
          <section>
            <Heading>{t('set.picture')}</Heading>
            {canFill() && <Row name={t('full.name')}><Toggle on={full} onChange={setFull} label={t('full.name')} data-testid="full-screen-toggle" /></Row>}
            {needsIcon() && onOpenHomeScreen && <Row name={t('full.name')} what={t('home.lead')}><Button variant="secondary" size="sm" className="min-h-[40px]" onClick={onOpenHomeScreen} data-testid="settings-home-screen">{t('home.how')}</Button></Row>}
            <Row name={t('set.smooth')} what={t('set.smooth.what')}><Toggle on={s.cap === 0} onChange={(on) => s.setCap(on ? 0 : 60)} label={t('a11y.frameRate')} data-testid="frame-cap-toggle" /></Row>
            <Row name={t('set.stats')}><Toggle on={showStats} onChange={setShowStats} label={t('set.stats')} data-testid="stats-toggle" /></Row>
            <HowItRan />
            {!s.friends && <SpeedRow />}
          </section>
        </div>
      </div>
    </MenuPage>
  );
});
