# The bag shows pictures, not glyphs

Every item now has a 256 px picture (`frontend/src/ui/arms/<slug>.webp`), drawn once and shipped as a picture: weapons from their own
shipped models, everything else from `scripts/art/forge/goods.py`. The glyph stays only as the fallback for a thing without one. Blocks
keep their isometric block picture.

**One file each, not an atlas.** A page asks only for what it shows (a full bag is about 20 pictures), a new item is one new file, and two
people can add items without repainting the same sheet.

**Our own models, not free ones.** The free potions, crowns and helmets we have are each in their maker's style; side by side they look
like a jumble. One kit of stuffs and one light make thirty things look like one set.

**No outline, no rarity colour in the picture.** The tile behind says the rarity, so an item keeps one picture at any rarity.
