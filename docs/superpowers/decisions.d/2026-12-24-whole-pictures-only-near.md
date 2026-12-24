# Whole pictures only of what is near (2026-12-24)

A phone ends a page that holds too much, so a kind of body that nobody has been near for twenty seconds goes small on the
graphics chip: the steps of 128 pixels and under, about a sixtieth of the whole, which is all that one so far off shows. A body
within 50 m of the camera asks for its pictures (`wantPictures`, `render/nearPictures.ts`); they come from where
`render/letGo.ts` parks them and are swapped in one go. A hand, a weapon and a hero never ask, so theirs stay whole.
The whole model isn't unloaded, because its shaders would be built again as it came back, and that stops the game.

A monster whose model is still on its way isn't drawn, stands still and strikes nobody; then it rises out of the ground. The
dark capsule that stood in for it is gone.
