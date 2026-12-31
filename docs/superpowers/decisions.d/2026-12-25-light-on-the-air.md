# Light on the air

The inside of a wood was green on green: the sun came down in spots on the ground and nothing showed the way it had come. On the finest tier the air
itself is lit now (`render/airLight.ts`): a small picture whose points walk from the eye to what they see and ask the sun's own three shadow maps twelve times
on the way whether light is there. So the beams are true ones, of leaves, roofs, rocks and the moon, whichever way the eye looks. The older shafts (`nodePostFx.tsx`
buildSunShafts) stay for the sun's own face among clouds, which no shadow map knows.

It is worked out at half the size the soft light has, by day and night, only where it shows: under trees, and in the open while the light is low. Elsewhere
the pass does not run. `window.__craftyPasses` has it as `air`.
