# 2026-12-20: the guiding beams step aside on arrival, the Shadow Dragon reads, the cascades stop leaking

- **The guiding beams fade out as the player arrives: gone within 40 m of their target, whole past 120 m**
(frontend/src/world/beaconFade.js, Terrain.jsx FarBeacon). The first real-GPU frames of the dragon arena (DECISIONS item 857's
run on 5db0a7c4) showed a flat violet wall over the left third of the rest, fireball and summon frames, and a teal pair
of columns on the right. Neither was a renderer fault. They were FarBeacon's two guiding beams: the Blight Heart's 8 m
halo and 3.4 m core standing on the lair 16 m from the arena camera, and the beam to the nearest dark shrine 37 m
away. They are drawn wherever the target is once the player is within 150 m of it, so on arrival they stood beside the
camera. A beam's opacity is now its material's own times beaconFade(distance), a smooth step from 0 at 40 m to 1 at
120 m; from spawn and across the frontier it is unchanged, and at the lair the monolith (world/LandmarkField.jsx) and
the shrine itself are in sight. The look workflow now shoots the dragon arena when a change touches a beacon as well as
the dragon, so this fix is seen on the real GPU. Reflection: the frames that showed the wall were the first ever taken
at the lair, because the dragon set is opt-in; a view the lookbook never stands in hides every fault that only shows
there, so a fix to a place is shot at that place.

- **The Shadow Dragon reads at every hour: lightable scales and an edge light in its eye colour, brighter while
it is downed** (frontend/scripts/art/build-dragon.py, src/render/models/boss-dragon.glb, characterStyle.js
dragonEdge, DragonBody.jsx, BossEntity.jsx). The arena frames showed the dragon as a near-black shape on a dark sky
at all four times of day and invisible once stunned. Two causes stacked. The model's typical scale reflected 2.1% of
the light that reaches it (median vertex luminance, linear): '#2E2A55' and darker, shaded down at the foot, a body no
light could show. And the fight replaces the clock's light with the obsidian state at every hour (render/mood.js),
whose sky is near black and whose light is a dim red key and fill, while the dragon's rim was its phase colour,
indigo '#4B0082' in phase one, at the mobs' 0.35: a contrast ratio of about 1.0 against that sky. The scales are now
dusk indigo ('#4B4488', belly '#8676B4'; median 5.2%, held at 4% or more by dragonModel.test.js), rebuilt with Blender
5.3's bpy (installed from PyPI for this; the build is reproducible: the unchanged script rebuilt the committed file
byte for byte first). The rim is the eyes' colour per phase (lilac, amber, rose; the eyes now read the same list), at
0.9, and 1.5 while it is staggered or knocked down, so the window to strike reads from across the arena;
dragonEdge.test.js holds a contrast of 3 or more against every obsidian sky colour in every phase. The fight's dark
grade stays: the dread is the sky's and the land's, and the dragon is the one bright edge in it. Reflection: the
dragon was authored to look like shadow in Blender's own preview, lit by a grey sky, and never checked under the light
it is fought in; an asset's colours are judged under its scene's light, so a model's paint now has a floor in its
test, and the bpy route makes every authored model rebuildable in this session.

- **Stepping onto high and off no longer leaks the sun cascades' shadow maps** (frontend/src/render/sunCascades.js
disposeCascades, Atmosphere.jsx). Two WebGPU e2e cases had been red since the cascades landed (DECISIONS item 835), on main
713849bb as on this branch: post-fx-once read the GPU's textures grow from 49 to 91 over 20 tier steps, and
shadow-tier read no shadow target at high. The growth was exactly 7 mounts of the cascades times 3 maps and their
depth: three's CSMShadowNode.dispose (r187) takes its cascade lights out of the scene and frees nothing else, so each
step onto high left three shadow targets on the GPU. disposeCascades frees each cascade light's shadow and each
cascade's ShadowNode before the node. shadow-tier read the light's own map, which the cascades never draw; its test
hook now reads the cascade lights' maps under the cascades. Reflection: the WebGPU arm is not required, and two reds
on it sat for three days through two landings of mine, under a rule that says to read it before a claim; the reds
read as the slow-runner noise around them. A red that names a renderer object (a shadow target, a texture count) is
read on its own before it is called noise, whatever else failed in the run.
