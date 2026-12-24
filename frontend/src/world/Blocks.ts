import type { BlockName } from './blockIds.ts';

interface BlockLook { color: `#${string}`; name: string; transparent?: boolean; emissive?: boolean }
const LOOKS = {
    grass: { color: '#567C35', name: 'Grass Block' },
    dirt: { color: '#976D4D', name: 'Dirt' },
    stone: { color: '#707070', name: 'Stone' },
    wood: { color: '#8F7748', name: 'Oak Wood' },
    birch_wood: { color: '#E8DCC8', name: 'Birch Wood' },
    leaves: { color: '#3B8C2A', name: 'Leaves' },
    glass: { color: '#F0F8FF', name: 'Glass', transparent: true },
    water: { color: '#3F76E4', name: 'Water', transparent: true },
    lava: { color: '#FF4500', name: 'Lava', emissive: true },
    diamond: { color: '#4FD0E7', name: 'Diamond Ore', emissive: true },
    gold: { color: '#FCEE4B', name: 'Gold Ore' },
    iron: { color: '#D8AF93', name: 'Iron Ore' },
    coal: { color: '#2F2F2F', name: 'Coal Ore' },
    sand: { color: '#DBD3A0', name: 'Sand' },
    snow: { color: '#ECEFFB', name: 'Snow' },
    cactus: { color: '#4C803F', name: 'Cactus' },
    cobblestone: { color: '#7F7F7F', name: 'Cobblestone' },
    flower_red: { color: '#FF3333', name: 'Red Flower', transparent: true },
    flower_yellow: { color: '#FFD700', name: 'Yellow Flower', transparent: true },
    chest: { color: '#A0522D', name: 'Wooden Chest' },
    lantern: { color: '#F2A93B', name: 'Lantern', emissive: true },
    tidestone: { color: '#9EBEB2', name: 'Tidestone' },
    crackstone: { color: '#BC625C', name: 'Crusted Stone' }
} as const satisfies Record<BlockName, BlockLook> & Record<string, BlockLook>;
/** A block as the bag and the hotbar name it: every one the engine draws, and those it draws as another. */
export type BlockKind = keyof typeof LOOKS;
export const BLOCK_TYPES: Readonly<Record<BlockKind, BlockLook>> = LOOKS;

// Nine slots (ui/hud/Belt.tsx sizes the bar for nine). The lantern, the night's build verb, stands among the builder's
// blocks; diamond does not, since placing one spends what the Forge's Diamond Sword and relic tiers take.
export const HOTBAR_BLOCKS: readonly BlockKind[] = ['grass', 'dirt', 'stone', 'wood', 'glass', 'lantern', 'sand', 'cobblestone', 'chest'];
