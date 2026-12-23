# What the blood moon looks like

2026-12-23. A player should know at a glance, on a phone, that tonight is different, and still read every monster.

- **The red is the moon's, not the frame's.** Shade stays a cool blue at least as bright as an ordinary night's; the faces
  the moon reaches are crimson; the sky runs from near black to ember. Its colours are a second set of keys for
  the colour script, in `src/render/bloodSky.ts`; they ride the night's chunk, so the boot carries only the place for them. A red filter over the picture was the thing to avoid: it hides the
  ground and the windups together.
- **One number** (`src/render/bloodSky.ts`, on the sky frame as `blood`) eases all of it by the sky's own clock. Before the
  dawn it asks about the night just ending, so the tick that turns the day over changes nothing.
- **The moon is huge and hangs at 17 degrees**, inside a level gaze. Its light stays on the pale moon's higher arc: from the
  disc's own height every tree would lay its shadow across the fight.
- **The Hearth is the one gold thing.** Green leaves under crimson light turn gold, so the woods take a wine tint that night, the
  far ones too (`wine` in `src/world/farGround.ts`): without it every wood past the loaded chunks stood pale gold.
- **Past red is gold.** Every edge is red that night, so a windup burns on toward gold there, brighter and wider, for every
  monster.
- **A crest sits on the head it belongs to** (`src/render/RankWear.tsx`), measured on each sculpted body, one draw for all of
  it. It follows the head's bone from beside the bones, which are hidden so that no pass walks them: hung under one it is
  never drawn. Laid out for the box mobs, every elite's crest floated two thirds of a metre over the sculpted ones. The box a monster
  falls back to when its model fails to load wears no rank any more: nobody met one, and it was code at boot.
- **The sculpted bodies have no ink line,** so a blood monster's red edge is the edge light itself, turned up, and a windup
  burns through the same light.
