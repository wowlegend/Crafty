import { BlockIcon, Icon } from '../primitives/index.ts';
import { getItemIcon } from '../../data/items.js';
import { isBlock } from '../menu/names.ts';
import { itemPicture } from './itemPictures.ts';

/** The picture of an item or a block, wherever one is shown: the bag, the Forge, a trade, a toast. */
export const ItemIcon = ({ itemName, size = 42 }: { itemName: string; size?: number }) => {
  if (isBlock(itemName)) return <BlockIcon type={itemName} size={size} />;
  const picture = itemPicture(itemName);
  // A picture runs to its own edges, where a glyph keeps a margin: a little larger, both fill the tile alike.
  if (picture) return <img src={picture} alt="" draggable={false} width={Math.round(size * 1.3)} height={Math.round(size * 1.3)} className="block max-w-none" />;
  return <Icon name={getItemIcon(itemName) ?? 'cube'} size={size} />;
};
