// SINGLE SOURCE OF TRUTH for Crafty's visual palette (spec §4).
// Three palette STATES share identical keys so the day/night + danger
// system can lerp between them without ever hitting `undefined`.

/** @internal Exported for the tests that enumerate it. */
export const PALETTE_KEYS = [
  'skyTop', 'skyMid', 'skyHorizon', 'sun', 'fog',
  'grass', 'rock', 'rockShadow', 'waterShallow', 'waterDeep',
  'leaf', 'leafHi', 'trunk', 'heroCloth', 'heroAccent', 'mobBody', 'mobShadow',
];

/** @internal Exported for the tests that enumerate it. */
export const DANGER_STATES = ['dusk', 'obsidian'];

export const PALETTE = {
  // Explore (day) — bright Caribbean/Mediterranean noon (invigorating, high-luminance, clear)
  explore: {
    skyTop: '#1A5AD0', skyMid: '#2E8AE0', skyHorizon: '#CDEAF5', sun: '#FFFBF2', fog: '#CFEAF2',
    grass: '#7FB85E', rock: '#C2A06A', rockShadow: '#8A6B41', waterShallow: '#8FD3D8', waterDeep: '#3E86A6',
    leaf: '#4F9E63', leafHi: '#74C07E', trunk: '#6E4A30', heroCloth: '#E8C07A', heroAccent: '#2F6FAE',
    mobBody: '#58C6A2', mobShadow: '#2E8E74',
  },
  // Danger T1 — dusk-shift (night/combat, everyday)
  dusk: {
    skyTop: '#161B3A', skyMid: '#2E4A6E', skyHorizon: '#C25A3A', sun: '#FF8A4C', fog: '#3A2E40',
    grass: '#3E6E54', rock: '#7A5E3E', rockShadow: '#4A381F', waterShallow: '#2E6E7C', waterDeep: '#103040',
    leaf: '#2E5A44', leafHi: '#437A5C', trunk: '#3A2A1E', heroCloth: '#C9A86A', heroAccent: '#2F4F7E',
    mobBody: '#3E6E66', mobShadow: '#1C3A38',
  },
  // Danger T2 — full Obsidian (boss only)
  obsidian: {
    skyTop: '#0A0C14', skyMid: '#14182B', skyHorizon: '#2A1622', sun: '#FF6B5E', fog: '#241026',
    grass: '#2A2438', rock: '#262030', rockShadow: '#110C16', waterShallow: '#221034', waterDeep: '#08040E',
    leaf: '#2A1A33', leafHi: '#3E2A48', trunk: '#1A141E', heroCloth: '#2E2A3C', heroAccent: '#0C0A12',
    mobBody: '#2E2238', mobShadow: '#160E1C',
  },
};

// Emissive magic palette — the ONLY intended bloom sources (spec §3, §4)
export const MAGIC = {
  fire: '#FF7A3C', ice: '#6FC8FF', lightning: '#FFE066',
  arcane: '#B36BFF', nature: '#7FE0A0', default: '#46E0FF',
};

// Gold means mended (2026-12-23, the look Kevin picked: bright natural daylight, and gold only where there is magic). It runs
// in the giant's seams and in a broken place once it is whole; in the interface it says the same and nothing else: a place
// on the map, a mission done. What a press brings to life is ember, the fire's own orange, and stays clear of it.
export const GOLD = { bright: '#FFE7AD', glow: '#FFCB6F', low: '#FFAD4B' };

// ── The interface's own tokens: FIRELIGHT (2026-12-23). ──
// It is night in the frontier and everything that matters is lit by the Hearth. Surfaces are night-blue stone, text is
// moonlight, and one hot colour, ember, marks what is live: the thing you are on, the thing you can press, the thing
// that is yours. Magic is the shrines' pale green-blue. Corners are cut one cube deep (theme/firelight.css `.cut`).
// src/theme/cssVars.js derives the CSS variables and Tailwind's names from here.
export const UI = {
  color: {
    ink: '#070D12',
    panel:      '#13212A',   // modal / main card body
    panelRaise: '#1B2E39',   // header bar / raised surface
    panelFrame: '#15242E',   // HUD panel / toast / hotbar frame fill
    panelInset: '#0D181F',   // deep page background / behind-panels
    well:       '#101C24',   // inset well (paper-doll, deep grooves)
    slot:       '#1E323D',   // empty slot / tile / statbox / spell-ring fill (the key lighter step)
    control:    '#26404D',   // icon-button / close / secondary-button fill
    track:      '#091116',   // stat-bar / xp track groove
    // text
    text:       '#F6F0E2',
    textMuted:  '#A9BAC0',
    textInverse:'#2A1204',   // text on ember fills
    // edges: the hairline round a surface, and the same edge catching light
    line:       '#3A5664',
    lineRaise:  '#6C8C9A',
    magic:      '#7FE9D3',   // the shrines, objectives, anything the old powers made
    mended:     GOLD.glow,
    // ember
    accent:     '#FF9A3C',
    accentRaise:'#FFC58C',   // the ember at its brightest
    accentDeep: '#BF4F17',   // the ember where it cools
    // status
    danger:  '#FF6A5C',
    success: '#93DB7A',
    warn:    '#FFC857',
    info:    '#62C4F4',
    ember:'#FF8A2B',      // the one Aspect meter's bar (game/ember.js): ember-gold, between spell.fire and warn
    resonance:'#F5E3A1',  // ELEMANCER — white-gold catalyst (the armed imbue reticle)
    // rarity: a colour and, everywhere it shows, a row of cubes that counts it (RARITY_ORDER, ui/primitives/Rarity.jsx)
    rarity: {
      common:    '#A9BAC0',
      uncommon:  '#8FD672',
      rare:      '#62B2F7',
      epic:      '#C58BFF',
      legendary: '#FFC23D',
      mythic:    '#7FF2FF',
    },
    // spell-state glows (mirror MAGIC; fire-warm dominant)
    spell: {
      fire:      '#FF7A3C',
      ice:       '#6FC8FF',
      lightning: '#FFE066',
      arcane:    '#B36BFF',
      nature:    '#7FE0A0',
    },
    // stat-row icon tints (comp)
    statIcon: { atk: '#FF8A5C', def: '#46E0FF', spd: '#7FE0A0', crit: '#FFE066' },
  },
  radius: { sm: 3, md: 4, lg: 6 },            // small: the cut corner carries the shape
  border: { chrome: 2 },
  elevation: {
    sm: '0 1px 0 0 rgb(var(--ui-ink) / 0.7)',
    md: '0 2px 0 0 rgb(var(--ui-ink) / 0.7), 0 6px 14px -4px rgb(var(--ui-ink) / 0.6)',
    lg: '0 10px 30px -6px rgb(var(--ui-ink) / 0.75)',
    xl: '0 24px 80px -10px rgb(var(--ui-ink) / 0.9)',
  },
  type: {
    family: {
      display: "'Grenze', 'XiaoWei Core', 'XiaoWei Rest', 'Songti SC', serif",
      body:    "'Alegreya Sans', 'PuHuiTi Core', 'PuHuiTi Rest', 'PingFang SC', 'Microsoft YaHei', sans-serif",
    },
    // Alegreya Sans is small on its body, so the scale runs a step above the usual; nothing a player reads is under 13.
    size:   { xs: 13, sm: 15, base: 17, md: 19, lg: 23, xl: 30, xxl: 38, display: 52 },
    weight: { regular: 400, medium: 500, bold: 700, black: 900 },
    leading:{ tight: 1.02, snug: 1.25, normal: 1.45 },
  },
  z: { scene: 1, hud: 100, panel: 200, modal: 300, toast: 400, tooltip: 500, devOverlay: 9000 },
  motion: {
    duration: { fast: 120, base: 200, slow: 320 },
    easing: {
      standard:   'cubic-bezier(0.2, 0, 0, 1)',
      emphasized: 'cubic-bezier(0.3, 0, 0, 1)',
      exit:       'cubic-bezier(0.4, 0, 1, 1)',
    },
  },
};

// Rarity tiles: a two-stop fill, the edge's colour and the icon's (ui/primitives/Slot.jsx).
export const RARITY_FILL = {
  common:    { from: '#263D49', to: '#1A2C36', ring: '#5D7885', icon: '#E6EEF0' },
  uncommon:  { from: '#32632F', to: '#1A351D', ring: '#8FD672', icon: '#E2FBD6' },
  rare:      { from: '#1F5688', to: '#14314F', ring: '#62B2F7', icon: '#CBE6FF' },
  epic:      { from: '#593088', to: '#301B4D', ring: '#C58BFF', icon: '#EBD7FF' },
  legendary: { from: '#9C6410', to: '#4C2C08', ring: '#FFC23D', icon: '#FFEBB4' },
  mythic:    { from: '#5FD9F2', to: '#0F4E78', ring: '#DDFBFF', icon: '#FFFFFF' },
  gear:      { from: '#5A3A1A', to: '#2C1D10', ring: '#FF9A3C', icon: '#FFDDBB' },
};

/** What a block's picture has besides its own colour (ui/primitives/BlockIcon.jsx). */
export const BLOCK_PAINT = { earth: '#8A6244', lock: '#FFC58C', glow: '#FFF3C4' };

/** The rarities from the plainest up: a rarity's place here is how many cubes mark it. */
export const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'] as const;
export type Rarity = (typeof RARITY_ORDER)[number];
