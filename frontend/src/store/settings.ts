// settings.ts: what the player has chosen in Settings, for this browser and every world (game/settingsPersist.ts keeps it), and what they
// have been shown of the controls.
import { motionIntensity } from '../game/a11y.ts';
import { loadZhStrings, zhStringsLoaded } from '../i18n/strings.ts';
import { surely } from '../utils/late.ts';
import { readControls, writeControlsCardDone, writeControlsSeen } from '../game/controlsSeen.ts';
import type { GetState, SetState, Slice } from './gameState.ts';

export interface SettingsFields {
  /** The player's own say on it; null follows the device. */
  reducedMotionChoice: boolean | null;
}
export interface SettingsTakes {
  setLocale: [locale: string];
  setFrameCap: [fps: number];
  setJuiceIntensity: [share: number];
  applyReducedMotion: [reduced: boolean];
  setReducedMotion: [reduced: boolean];
  setSfxVolume: [share: number];
  setMusicVolume: [share: number];
  setMasterMuted: [muted: boolean];
  setLookSensitivity: [times: number];
  setInvertMouse: [on: boolean];
  setInvertPad: [on: boolean];
  setInvertTouch: [on: boolean];
  addControlsCardMs: [ms: number];
}

export const settings = (set: SetState, get: GetState) => ({
  // The Chinese faces load by themselves at the first Chinese character drawn (theme/cjkFonts.css).
  locale: 'en',
  // The one last asked for, which is saved: a flip to Chinese waits for its lines, and a flip back meanwhile must win.
  localeChoice: 'en',
  setLocale: (loc) => {
    const next = loc === 'zh-CN' ? 'zh-CN' : 'en';
    set({ localeChoice: next });
    if (next === 'zh-CN' && !zhStringsLoaded()) {
      void surely(() => loadZhStrings().then(() => { if (get().localeChoice === 'zh-CN') get().setLocale('zh-CN'); }))();
      return;
    }
    set({ locale: next });
    if (typeof document !== 'undefined') document.documentElement.lang = next;
  },

  // How strongly the view and the world answer a blow, and whether motion is reduced. Two fields each, since there are two facts: what the
  // player chose, which is saved, and what is in force, which the device's own reduced-motion setting can silence. With one, turning that
  // setting on and off again wrote over the choice.
  /** 1 is full, 0 off. */
  juiceIntensityChoice: 1,
  juiceIntensity: 1,
  setJuiceIntensity: (v) => set((st) => {
    const next = Math.max(0, Math.min(1, v));
    return { juiceIntensityChoice: next, juiceIntensity: next, ...(st.reducedMotion ? { reducedMotion: false, reducedMotionChoice: false } : null) };
  }),
  reducedMotion: false,
  reducedMotionChoice: null,
  setReducedMotion: (on) => set((st) => ({
    reducedMotion: on, reducedMotionChoice: on, juiceIntensity: motionIntensity(on, st.juiceIntensityChoice),
  })),
  applyReducedMotion: (prefersReduced) => set((st) => {
    const on = prefersReduced || st.reducedMotionChoice === true;
    return { reducedMotion: on, juiceIntensity: motionIntensity(on, st.juiceIntensityChoice ?? 1) };
  }),

  // At most 60 frames a second, on any display; 0 is the display's own rate, twice the work on a 120 Hz laptop (render/FrameCap.tsx).
  frameCap: 60,
  setFrameCap: (fps) => set({ frameCap: fps === 0 ? 0 : 60 }),

  sfxVolume: 1,
  setSfxVolume: (v) => set({ sfxVolume: Math.max(0, Math.min(1, v)) }),
  musicVolume: 1,
  setMusicVolume: (v) => set({ musicVolume: Math.max(0, Math.min(1, v)) }),
  // Silences both.
  masterMuted: false,
  setMasterMuted: (m) => set({ masterMuted: !!m }),

  // The mouse's and a dragging finger's, 0.3 to 2.5.
  lookSensitivity: 1,
  setLookSensitivity: (v) => set({ lookSensitivity: Math.max(0.3, Math.min(2.5, Number(v) || 1)) }),
  // Whether up looks down. Each kind of hands has its own say: many who want it of a stick do not want it of a mouse.
  invertMouse: false,
  setInvertMouse: (on) => set({ invertMouse: on }),
  invertPad: false,
  setInvertPad: (on) => set({ invertPad: on }),
  invertTouch: false,
  setInvertTouch: (on) => set({ invertTouch: on }),

  // Whether this browser has opened the controls panel once; whether its first-run card has had its time on screen and folded to the hint
  // (ui/CombatInstructions.tsx), how long it has been up this session, and the keys of it used this session, each of which leaves it.
  ...readControls(),
  markControlsSeen: () => { writeControlsSeen(); set({ controlsSeen: true }); },
  markControlsCardDone: () => { writeControlsCardDone(); set({ controlsCardDone: true }); },
  controlsCardMs: 0,
  addControlsCardMs: (ms) => set((st) => ({ controlsCardMs: st.controlsCardMs + Math.max(0, ms) })),
  controlsUsed: [] as readonly string[],
  markControlUsed: (key: string | undefined) => set((st) => (key && !st.controlsUsed.includes(key) ? { controlsUsed: [...st.controlsUsed, key] } : st)),
}) satisfies Slice;
