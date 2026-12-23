# Textures are read a step finer than the points ask

The world is shaded on about three quarters of the screen's points along a side, and TAAU puts the picture together from many
frames. A texture's size was still picked for those fewer points, so stone, bark and cloth were a step too soft and no history
could bring back what was in no frame. `render/sharpTextures.ts` now writes a bias into every texture read of every surface's
shader, so no material has to know of it: 0.43 of a step, and more where fewer points are shaded (`?points=`).

One sword fight drawn twice, frame for frame, with the view turning: at two thirds of the points 7 in 100 of the finest marks
were gone; with this, 1 in 100. At all the points it adds 2 in 100. No shimmer seen, since the same history smooths it.
