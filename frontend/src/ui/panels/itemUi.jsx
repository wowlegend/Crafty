import { BLOCK_TYPES } from '../../world/Blocks';
import { Icon } from '../primitives/index.js';
import { getItemIcon } from '../../data/items.js';
import { itemName as nameOf } from '../../i18n/names.ts';
import { useT } from '../../i18n/i18n.js';
import { itemPicture } from './itemPictures.ts';

// ItemIcon (S3 de-monolith from GamePanels): the shared item/block glyph used by Inventory AND the Forge card -> a leaf
// module both import, so neither panel imports the other.
export const ItemIcon = ({ itemName, size = 42 }) => {
    const t = useT();
    const picture = itemPicture(itemName);
    // A picture runs to its own edges, where a glyph keeps a margin: a little larger, both fill the tile alike.
    if (picture) return <img src={picture} alt="" draggable={false} width={Math.round(size * 1.3)} height={Math.round(size * 1.3)} className="block max-w-none" />;
    const icon = getItemIcon(itemName);
    if (icon) return <Icon name={icon} size={size} />;
    const swatch = Math.round(size * 0.62);
    const blockColor = BLOCK_TYPES[itemName]?.color;
    return (
        <div
            className="rounded-sm grid place-items-center border-chrome border-ink"
            style={{ width: swatch, height: swatch, backgroundColor: blockColor || 'rgb(var(--ui-slot))' }}
            title={nameOf(t, itemName)}
        />
    );
};
