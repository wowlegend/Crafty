/** @type {import('tailwindcss').Config} */
// Theme wired from src/theme/tokens.js via the --ui-* CSS vars that
// src/theme/cssVars.js writes to :root at boot. Colors use rgb(var() / <alpha>)
// so opacity modifiers work; scalars mirror TW_SCALES. SoT parity is enforced by
// tests/theme/tailwind-wiring.test.js (config refs ⇔ CSS_VAR_MAP) — DO NOT add a
// --ui-* name here without adding it to cssVars.js (the test will fail).
const c = (v) => `rgb(var(${v}) / <alpha-value>)`;

module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}', './index.html'],
  // Read off data (an item's rarity, a spell's element), so no source file spells them out.
  safelist: [{ pattern: /^text-(rarity|spell)-/ }],
  theme: {
    extend: {
      colors: {
        ink: c('--ui-ink'),
        panel: c('--ui-panel'),
        'panel-raise': c('--ui-panel-raise'),
        'panel-frame': c('--ui-panel-frame'),
        'panel-inset': c('--ui-panel-inset'),
        well: c('--ui-well'),
        slot: c('--ui-slot'),
        control: c('--ui-control'),
        track: c('--ui-track'),
        text: c('--ui-text'),
        'text-muted': c('--ui-text-muted'),
        'text-inverse': c('--ui-text-inverse'),
        accent: c('--ui-accent'),
        'accent-raise': c('--ui-accent-raise'),
        'accent-deep': c('--ui-accent-deep'),
        line: c('--ui-line'),
        'line-raise': c('--ui-line-raise'),
        magic: c('--ui-magic'),
        danger: c('--ui-danger'),
        success: c('--ui-success'),
        warn: c('--ui-warn'),
        info: c('--ui-info'),
        ember: c('--ui-ember'),
        resonance: c('--ui-resonance'),
        rarity: {
          common: c('--ui-rarity-common'),
          uncommon: c('--ui-rarity-uncommon'),
          rare: c('--ui-rarity-rare'),
          epic: c('--ui-rarity-epic'),
          legendary: c('--ui-rarity-legendary'),
          mythic: c('--ui-rarity-mythic'),
        },
        spell: {
          fire: c('--ui-spell-fire'),
          ice: c('--ui-spell-ice'),
          lightning: c('--ui-spell-lightning'),
          arcane: c('--ui-spell-arcane'),
          nature: c('--ui-spell-nature'),
        },
        stat: {
          atk: c('--ui-stat-atk'),
          def: c('--ui-stat-def'),
          spd: c('--ui-stat-spd'),
          crit: c('--ui-stat-crit'),
        },
      },
      borderRadius: { sm: 'var(--ui-radius-sm)', md: 'var(--ui-radius-md)', lg: 'var(--ui-radius-lg)' },
      borderWidth: { chrome: 'var(--ui-border-chrome)' },
      fontFamily: {
        display: ['Grenze', 'XiaoWei Core', 'XiaoWei Rest', 'Songti SC', 'serif'],
        body: ['Alegreya Sans', 'PuHuiTi Core', 'PuHuiTi Rest', 'PingFang SC', 'Microsoft YaHei', 'sans-serif'],
      },
      fontSize: {
        xs: ['13px', { lineHeight: '1.25' }],
        sm: ['15px', { lineHeight: '1.25' }],
        base: ['17px', { lineHeight: '1.25' }],
        md: ['19px', { lineHeight: '1.25' }],
        lg: ['23px', { lineHeight: '1.25' }],
        xl: ['30px', { lineHeight: '1.02' }],
        xxl: ['38px', { lineHeight: '1.02' }],
        display: ['52px', { lineHeight: '1.02' }],
      },
      boxShadow: {
        'elev-sm': 'var(--ui-elev-sm)',
        'elev-md': 'var(--ui-elev-md)',
        'elev-lg': 'var(--ui-elev-lg)',
        'elev-xl': 'var(--ui-elev-xl)',
      },
      zIndex: { 'scene': '1', 'hud': '100', 'panel': '200', 'modal': '300', 'toast': '400', 'tooltip': '500', 'dev-overlay': '9000' },
      // MIRRORS TW_SCALES.transitionDuration / .transitionTimingFunction (src/theme/cssVars.js), which
      // this CJS file cannot import. UI.motion had no consumer in src at all before 2026-08-11 -- the
      // scale existed and nothing rendered with it. The deep-parity test in tests/theme is what keeps
      // these two copies honest; for colours that test did not exist and the drift had already happened.
      transitionDuration: { fast: '120ms', base: '200ms', slow: '320ms' },
      transitionTimingFunction: {
        standard: 'cubic-bezier(0.2, 0, 0, 1)',
        emphasized: 'cubic-bezier(0.3, 0, 0, 1)',
        exit: 'cubic-bezier(0.4, 0, 1, 1)',
      },
      // M6 #6: `animate-fade-in` was referenced by 8 panels (Credits/Quest/Crafting/GamePanels) but NO
      // keyframe existed -> a silent no-op (panels popped in). A short 150ms opacity fade; it settles well
      // before the visual harness's 900ms capture delay, so the deterministic baselines stay byte-identical.
      keyframes: {
        fadeIn: { from: { opacity: '0' }, to: { opacity: '1' } },
      },
      animation: {
        'fade-in': 'fadeIn 150ms ease-out',
      },
    },
  },
  plugins: [],
};
