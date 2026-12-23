import type { BlockName } from './blockIds.ts';

interface BlockLook { color: `#${string}`; name: string; texture: string; transparent?: boolean; emissive?: boolean }
const LOOKS = {
    grass: { color: '#567C35', name: 'Grass Block', texture: 'grass' },
    dirt: { color: '#976D4D', name: 'Dirt', texture: 'dirt' },
    stone: { color: '#707070', name: 'Stone', texture: 'stone' },
    wood: { color: '#8F7748', name: 'Oak Wood', texture: 'wood' },
    birch_wood: { color: '#E8DCC8', name: 'Birch Wood', texture: 'birch' },
    leaves: { color: '#3B8C2A', name: 'Leaves', texture: 'leaves' },
    glass: { color: '#F0F8FF', name: 'Glass', texture: 'glass', transparent: true },
    water: { color: '#3F76E4', name: 'Water', texture: 'water', transparent: true },
    lava: { color: '#FF4500', name: 'Lava', texture: 'lava', emissive: true },
    diamond: { color: '#4FD0E7', name: 'Diamond Ore', texture: 'diamond', emissive: true },
    gold: { color: '#FCEE4B', name: 'Gold Ore', texture: 'gold' },
    iron: { color: '#D8AF93', name: 'Iron Ore', texture: 'iron' },
    coal: { color: '#2F2F2F', name: 'Coal Ore', texture: 'coal' },
    sand: { color: '#DBD3A0', name: 'Sand', texture: 'sand' },
    snow: { color: '#ECEFFB', name: 'Snow', texture: 'snow' },
    cactus: { color: '#4C803F', name: 'Cactus', texture: 'cactus' },
    cobblestone: { color: '#7F7F7F', name: 'Cobblestone', texture: 'cobblestone' },
    flower_red: { color: '#FF3333', name: 'Red Flower', texture: 'flower', transparent: true },
    flower_yellow: { color: '#FFD700', name: 'Yellow Flower', texture: 'flower', transparent: true },
    chest: { color: '#A0522D', name: 'Wooden Chest', texture: 'wood' },
    lantern: { color: '#F2A93B', name: 'Lantern', texture: 'lantern', emissive: true },
    tidestone: { color: '#9EBEB2', name: 'Tidestone', texture: 'tidestone' },
    crackstone: { color: '#BC625C', name: 'Crusted Stone', texture: 'crackstone' }
} as const satisfies Record<BlockName, BlockLook> & Record<string, BlockLook>;
/** A block as the bag and the hotbar name it: every one the engine draws, and those it draws as another. */
export type BlockKind = keyof typeof LOOKS;
export const BLOCK_TYPES: Readonly<Record<BlockKind, BlockLook>> = LOOKS;

// Nine slots (ui/hud/Belt.jsx sizes the bar for nine). The lantern, the night's build verb, stands among the builder's
// blocks; diamond does not, since placing one spends what the Forge's Diamond Sword and relic tiers take.
export const HOTBAR_BLOCKS: readonly BlockKind[] = ['grass', 'dirt', 'stone', 'wood', 'glass', 'lantern', 'sand', 'cobblestone', 'chest'];
