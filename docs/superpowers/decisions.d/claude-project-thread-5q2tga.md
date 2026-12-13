## 2026-12-13 (The look, V2: monsters that fight in their own clips) — [KEVIN] "free tools, with scripted Blender as the main asset pipeline"

D+1. **The Bonepicker winds up, strikes, flinches and dies in its own Blender clips.** `build-character.py` keys four
     held poses beside idle and walk (`windup` 0.5 s, `strike` 0.33 s, `hit` 0.25 s, `death` 0.5 s). The game does
     not play them as loops: `combatPose` in `render/characterInstance.js` reads the mob's own timers (death from
     `dyingUntil`, the flinch from `lastHit` on the wall clock, the windup from `windupUntil` and the strike from
     `lastAttackTime` on the world clock, in that order) and the instance scrubs that one clip to the matching phase
     with idle and walk at weight 0, so a paused world holds the pose and the timers the gameplay already uses drive
     the look with no new state. The boxes' own windup tint, flash and dissolve still play over it.
     **Gates:** `characterModels.test.js` steps an instance through each phase and reads the bone poses; the seam test
     now covers idle and walk only, because a held pose is not a loop. `world-delta-census-gates` lists the new
     world-clock reader. **RSI:** the first glTF test read a quaternion's x to tell a raised arm, which is near 0
     because a clip's rotation carries the rest; every pose test now reads a bone's world position, and
     `characterModels.test.js` has the helper.

D+2. **The ember gauntlets are rounded, not boxes.** The first-person hands were twelve sharp boxes; each part is now a
     `RoundedBoxGeometry` (three segments, a radius per part from 0.005 for the cores to 0.06 for the forearm), built
     once and shared. The viewmodel gate checks the bounding box still equals the authored size and that no vertex
     sits within 0.6 of a radius of a box corner; the form gate checks the drawn cores are rounded.

D+3. **Seven mob types draw authored bodies, on two rigs.** Beside the Bonepicker: the Husk (zombie: a moss-grey dead
     farmhand that shambles with its arms out, green eyes glowing), the Ember Husk (burnt char and ash, a spiked crown, an
     ember heart glowing through its chest), the Moss Brute (a 3.3 m giant of stone and earth under mossy shoulders) and
     the Duskhound (a lean dusk-coloured hound with a spiked mane and violet eyes), all hostile and all fighting in their
     own scrubbed clips; and the Ox and the Boar, passive, trotting and grazing. A four-legged rig keeps the biped's
     eight bone names (the spine along the back, the arms as forelegs), so the instance code runs unchanged; the
     Duskhound's is narrower and has its own crouch, spring, flinch and fall. A gait alone no longer sends a mob to the
     box: every hybrid carries a body size, and the Duskhound's `legMode` is its type's own. The spider-legged types
     keep their boxes until a rig with eight legs exists. Two assertions changed with their reasons: the face paint is
     read in the model's upper half and the eye glow by its head bone, since a four-legged head sits low and its hooves
     are as dark as an eye. The boot ceiling rose 242 B for the table and the rounded hands; the later entries fit in
     the room it kept.

D+4. **The asset pipeline is Blender run from code; fal is declined and the CC0 file hosts are out of reach.** Kevin
     asked why not fal (paid image-to-3D) beside Blender: it was priced and he declined it ("Not paying for fal yet").
     The free image-to-3D makers (Tripo, Meshy, Hunyuan3D) give a dense untextured or baked-texture mesh with no rig,
     which still needs Blender to retopologise, paint and rig, and their free tiers need a sign-in; so `bpy` stays the
     pipeline and a rendered comparison went to Kevin. Quaternius's animation pack lives on itch.io, whose download
     step goes through a file host the cloud browser cannot reach even with the three domains Kevin allowed, so the
     clips are keyed here. ElevenLabs (Kevin's subscription) is the sound path once a key is in the environment; the
     look does not wait on it. **RSI:** CI never runs Blender, so nothing caught a committed model its script no
     longer builds: `frontend/scripts/art/check-models.sh` rebuilds all eleven and compares them byte for byte, to run
     before a commit that touches the script or a model.

D+5. **These commits rode on the characters PR after its first landing run went red on a known flake.** The prepared
     sha of the V2 characters (items 608 to 610) failed shard 5/8 on light-pool's program count, all three tries, on
     code a run 30 minutes earlier passed; this session's token cannot re-run a job, so the next work was added rather
     than an empty commit. **RSI:** the flake row (REVIEW:w2f:light-pool-first-attempt-programs) now records that the
     authored models widen the spread, which makes its accepted fix, a mob-free world for the casts, the next step.
