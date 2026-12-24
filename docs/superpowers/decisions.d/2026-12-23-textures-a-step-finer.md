# Textures are read a step finer than the points ask

The world is shaded on about three quarters of the screen's points along a side, and TAAU puts the picture together from many
frames. A texture's size was still picked for those fewer points, so stone, bark and cloth were a step too soft and no history
could bring back what was in no frame. `render/sharpTextures.ts` now writes a bias into every texture read of every surface's
shader, so no material has to know of it: 0.74 of a step, what the biggest screens need. FSR 2 asks for more still.
Only in the world's own picture: a shadow map and a tree baked for far off are drawn once, on all their points, and nothing smooths
them after.

One sword fight drawn twice, frame for frame, with the view turning: at two thirds of the points 7 in 100 of the finest marks were
gone; with this, 1 in 100. Standing still in the village the stones hold a third more fine detail, and nothing shimmers: from one
frame to the next they change no more than before.
