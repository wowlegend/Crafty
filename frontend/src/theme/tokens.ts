// tokens.ts: the colours, sizes and faces the game is drawn with.

/** The sky while the dragon is up (render/mood.ts). */
export const PALETTE = {
  obsidian: { skyTop: '#0A0C14', skyMid: '#14182B', skyHorizon: '#2A1622', fog: '#241026' },
};

// The elements: magic is what glows.
export const MAGIC = {
  fire: '#FF7A3C', ice: '#6FC8FF', lightning: '#FFE066',
  arcane: '#B36BFF', default: '#46E0FF',
};

// Gold means mended. It runs in the giant's seams and in a broken place once it is whole; in the interface it says the same and nothing
// else: a place on the map, a mission done. What a press brings to life is ember, the fire's own orange, and stays clear of it.
export const GOLD = { bright: '#FFE7AD', glow: '#FFCB6F', low: '#FFAD4B' };

// The interface: surfaces are night-blue stone, text is moonlight, and one hot colour, ember, marks what is live. Magic is the shrines' pale
// green-blue. theme/cssVars.ts writes the colours as CSS variables, and tailwind.config.cjs makes its classes of the rest.
export const UI = {
  color: {
    ink: '#070D12',
    panel:      '#13212A',   // modal / main card body
    panelRaise: '#1B2E39',   // header bar / raised surface
    panelInset: '#0D181F',   // deep page background / behind-panels
    slot:       '#1E323D',   // empty slot / tile / statbox / spell-ring fill
    control:    '#26404D',   // icon-button / close / secondary-button fill
    text:       '#F6F0E2',
    textMuted:  '#A9BAC0',
    textInverse:'#2A1204',   // text on ember fills
    // edges: the hairline round a surface, and the same edge catching light
    line:       '#3A5664',
    lineRaise:  '#6C8C9A',
    magic:      '#7FE9D3',   // the shrines, objectives, anything the old powers made
    mended:     GOLD.glow,
    accent:     '#FF9A3C',
    accentRaise:'#FFC58C',   // the ember at its brightest
    accentDeep: '#BF4F17',   // the ember where it cools
    danger:  '#FF6A5C',
    success: '#93DB7A',
    warn:    '#FFC857',
    info:    '#62C4F4',
    ember:   '#FF8A2B',   // the ember meter's bar (game/ember.ts)
    // a colour and, everywhere it shows, a row of cubes that counts it (ui/primitives/Rarity.tsx)
    rarity: {
      common:    '#A9BAC0',
      uncommon:  '#8FD672',
      rare:      '#62B2F7',
      epic:      '#C58BFF',
      legendary: '#FFC23D',
      mythic:    '#7FF2FF',
    },
    spell: { fire: MAGIC.fire, ice: MAGIC.ice, lightning: MAGIC.lightning, arcane: MAGIC.arcane },
    stat: { atk: '#FF8A5C', def: '#46E0FF', spd: '#7FE0A0', crit: '#FFE066' },
  },
  radius: { md: 4, lg: 6 },   // small: the cut corner carries the shape
  type: {
    family: {
      display: "'Grenze', 'XiaoWei Core', 'XiaoWei Rest', 'Songti SC', serif",
      body:    "'Alegreya Sans', 'PuHuiTi Core', 'PuHuiTi Rest', 'PingFang SC', 'Microsoft YaHei', sans-serif",
    },
    // Alegreya Sans is small on its body, so the scale runs a step above the usual; nothing a player reads is under 13.
    size:   { xs: 13, sm: 15, base: 17, md: 19, lg: 23, xl: 30, xxl: 38 },
    leading:{ tight: 1.02, snug: 1.25 },
  },
};

// Rarity tiles: a two-stop fill, the edge's colour and the icon's (ui/primitives/Slot.tsx).
export const RARITY_FILL = {
  common:    { from: '#263D49', to: '#1A2C36', ring: '#5D7885', icon: '#E6EEF0' },
  uncommon:  { from: '#32632F', to: '#1A351D', ring: '#8FD672', icon: '#E2FBD6' },
  rare:      { from: '#1F5688', to: '#14314F', ring: '#62B2F7', icon: '#CBE6FF' },
  epic:      { from: '#593088', to: '#301B4D', ring: '#C58BFF', icon: '#EBD7FF' },
  legendary: { from: '#9C6410', to: '#4C2C08', ring: '#FFC23D', icon: '#FFEBB4' },
  mythic:    { from: '#5FD9F2', to: '#0F4E78', ring: '#DDFBFF', icon: '#FFFFFF' },
  gear:      { from: '#5A3A1A', to: '#2C1D10', ring: '#FF9A3C', icon: '#FFDDBB' },
};

/** What a block's picture has besides its own colour (ui/primitives/BlockIcon.tsx). */
export const BLOCK_PAINT = { earth: '#8A6244', lock: '#FFC58C', glow: '#FFF3C4' };

/** The rarities from the plainest up: a rarity's place here is how many cubes mark it. */
export const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'] as const;
export type Rarity = (typeof RARITY_ORDER)[number];
