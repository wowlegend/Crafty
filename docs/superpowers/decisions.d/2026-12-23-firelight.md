# The interface is redrawn as "Firelight", starting with the title

**What.** The bold-flat look (Lilita One, gold buttons, brown boxes, game-icons.net and lucide icons) goes. The new one is
the game's own story: it is night, and what matters is lit by the Hearth. Night-blue stone, cream text, one hot colour for
whatever is live, a corner cut out by one cube as the signature shape, our own 119-icon set, Grenze and Alegreya Sans
(ZCOOL XiaoWei and PuHuiTi behind them for Chinese, in one font stack the browser fetches only when a glyph needs it).
Rarity is a colour and a count of cubes, so it reads without the colour.

**The title.** The diorama, a second 3D scene built only for the title, is deleted. The title now films the player's own
world: `render/titleView.js` borrows the player's camera, circles the Hearth, and descends into the player's eyes when they
press Start. Until that world is ready a painted frontier (inline SVG) stands in, so the title is never empty and never
waits. It holds 30 frames a second: nobody is playing yet.

**Given up.** The primitives showcase and the creature parade (pages only developers saw) and their tests, which only held
the deleted code. The capture-DPR and capture-phase gates went with the diorama: one canvas is left.

**Order.** Title and foundation first, then menus, then the in-game display and touch controls. Until those land they wear
the new colours and fonts in their old layout.
