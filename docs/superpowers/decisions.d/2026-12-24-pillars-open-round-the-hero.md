# Pillars open round the hero too

The camera behind the hero stops at walls, but the fire pit's tusks, carts, banners and shrine pillars have no wall of their own, and one of them often filled
a third of the picture. The village and the landmarks now wear the dragon's hole (`render/seeThrough.ts`): what stands between the lens and the hero, or nearer
to the lens than an arm, is thrown away pixel by pixel. What the hero stands on is kept, by height and not by slope, or a cart's top rails would float.
Trees did this already near the eye. It costs those two materials their early depth test; if a phone feels it, put it on only while the lens is among them.
