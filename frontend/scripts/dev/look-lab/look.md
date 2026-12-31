# The look: where it stands (kept by the live-picture work; last written Dec 31, 12:37 Hong Kong time)

**Branch with everything unlanded:** `claude/blender-match-hj801z` (its history is main's old one, and the script that moves it was blocked as destructive: take pieces as patches, never merge it into main).
**Patches ready to land:** /mnt/project-files/crafty-renders/live-picture/patches; the README there says the order, the costs and what each does.
**The look the user picked:** bright "C" everywhere, gold light only where there is magic. Reference: crafty-renders/looks-v2/mix-C-bright-with-gold.jpg; guide crafty-renders/look-guide.md.

## Live (branch `live` stands at 83d3f947e since 11:17 Hong Kong time on Dec 31)
Thick grass and meadows at every setting, real leaves, birches, flower rivers, firs, jungle, palms, cacti, willows, mountains cut by rain, swamps that hold water, caves in split rock, the painted mesa, the fog island, the broken mountain (`world/crown.ts`, `crownFall.ts`, `crownFalls.ts`) that is there from the first moment and gets its crown back, the sky beast that sheds water, waterfalls to walk up to (`world/torrents.ts`), blue nights, low gold sun, whole high clouds, a phone's real trees. Since 09:15 on Dec 31: the open sky overhead (#779), birds (#784), dunes, laden firs and gusts one can see (#786).

Since 11:17 on Dec 31:
#791 a boulder beside the hero stays whole; #796 the Upside-Down Tower inside and out (`missions/tower/windows.ts`, `roomLight.ts`, `surfaces.ts`, `laidStone.ts`, `outsideLook.ts`); #802 flowers that shine by night (`render/petalLight.ts`); #807 the Mirror Shrine from outside (`missions/mirror/front.ts`); #809 a storm with an end; #812 the drawing tool has its trees again.
Since 12:20: #832 the Tower's rooms with the same look and half the work (a phone's great room 16 → 8 ms, a laptop's 61 → 32). On main, live with the next version: #834 no tree before the sun temple; #836 the ruined bell tower with one great arch over the Sunken Bell (`missions/bell/mouth.ts`, `halls/outdoors.ts`).

## Not landed yet
RULE since 10:25: nothing lands from here without a phone's and a laptop's time. On the branch in frontend/scripts/dev/look-lab/ready, copied to crafty-renders/live-picture/patches, made on the main in ready/MADE-ON; each has its own decision file:
- `06-light-on-the-air`: light on the air (`render/airLight.ts`), on every setting since 12:15. Laptops and tablets step through the sun's shadow maps at a quarter of the size; phones take four looks on a fixed pattern from one map. In a wood with a closed roof it lets shafts fall through made-up holes in the leaves, each worked out as a slanted column, so they stand still and need no map. It covers what is behind it and adds nothing (an older form burned wide sunny views to white). Its first form cost a laptop nothing in the lane and 1 to 5 ms in the jungle (noisy); this form's time is owed.
- `19-cliffs-have-beds`: cliffs cut from beds of stone, with ledges, slots and joints (`world/relief.ts`); the same beds painted on the far cliffs (`world/bedsNode.ts`), and the far land at the chunks' edge drawn from every cell of its map, so that no dark gap shows there on a phone. The biggest jump of the day; pictures: crafty-renders/live-picture/first-view/drawn-cliffs-*-dec31.jpg. Tell the mining thread when it lands: what one stands on, digs, climbs and hooks onto has not moved. All tests green. Waits for its time.
- `20-northern-lights`: tall folded curtains over the snow country by night, green to violet, on the snow and in the lakes, every third night over all lands (`render/aurora.ts`). Since 11:50 it asks the curtains a quarter as often as at first (15 looks at them a pixel, not 60) with the same picture. Drawn: first-view/drawn-northern-lights-*-dec31.jpg. Waits for its time, by the snow and by the crowded fire.
- `21-petals-fly-up`: petals from running feet, a great blow and a blade that mows, all worked out on the card from where and when they began (`scatter/petals.ts`); they shine by night. Waits for its time.
- `22-firs-are-whole`: conifer boughs lean by turns and carry a darker heart, so a fir at eye height isn't a bare spike; a phone's far trees are drawn at 96 points (`trees/growTree.ts`, `FarTreesView.tsx`). Waits for its time, by the snow.
- `23-boulders-are-stone`: a desert boulder's photograph is paled toward grey, so it is stone and not amber (`coverPropNodeMaterial.ts`, `coverProps.ts`). No cost.
19 and dug ground: what is dug, a cave's mouth and the ore on its walls are drawn as before; the beds begin a metre from a hole's rim. Checked by drawing a hole with ore cut into a cliff (look-lab/dig.tsx).
Runs that bring the times: 52886124807 (15, 16, 17: read), 52888097485 (06 as it was: read), 52892492630 (19 and a walk of 51 pictures), 52894432901 and the newest (20), 52896260456 (21), 52897664538 (20 as it is, the crowded night with all of them, and a walk of 51 pictures on a phone's screen), 52899836116 (06 as it is, on both screens), and the newest of the branch (22).
To make the patches again: each is one commit on a worktree of main; `git diff` commit by commit.
(The check "pictures" was mended on main by somebody else: a-phones-picture-has-the-thick-meadow.patch is not needed any more.)

## How to see things
- `npm run draw -- scene.tsx --finish` (no browser, no card): any place at any hour. Pattern of a scene: set worldSeed (12345 + 2^32 is a carved world) and seedClimate, then `world({ x, z, eye, look, hour, tier })`. Scenes and scripts: frontend/scripts/dev/look-lab in the branch, copied beside this page.
- On a rented Mac's card: push the branch with [tour] in the message: 32 pictures of the running game (scripts/visual/tour.mjs) at refs/vista/tour-<sha>. With [price]: what places cost, old against new (scripts/perf/card-parts.mjs, job "price" of vista.yml), pictures at refs/vista/price-<sha>. With [film climb,crown --fps 30 --scale 1.5 --crf 21]: films of the running game at refs/lab/20811-<sha8>-film.
- Always check a thing in the tour as well: the draw tool seeds the land itself, so it can't see faults of how the page opens, and it divides exactly where Apple's cards don't.
- A shade put on `material.receivedShadowNode` stops where the shadow maps stop; what must fall far off goes on `SunCascades.setup()` (render/sunCascadesNode.ts).

## Costs (rented Mac, a slow share of an M1; ms a frame of the card)
Laptop about 35 to 44, phone low 10 to 12, medium 11 to 17. Sixty a second is 16.7. The user's own Mac (M3 Max) is several times faster. The same build measured twice differs by up to 6 on a laptop: compare turn about, or don't believe it. Light on surfaces is the dearest part, 8 to 11. Never add more than about 1 ms on a phone without taking it off elsewhere.

## New ways to look and time (Dec 25, 05:46)
Tags in the message of a commit pushed to the branch: `[of main]` with [tour], [film ...] or [price] takes main's newest code with this branch's places and shots; `[with ready]` lays the waiting patches on it too. [price] [of main] builds main and main with the patches and times them turn about on a phone's screen, with pictures of both (refs/vista/price-<sha>/was and /now).

`[arrivals]` photographs the first minute of play a second at a time, main against main with the waiting patches (scripts/visual/arrivals.mjs), at refs/vista/arrivals-<sha>.
main's own `npm run draw` stops before the far trees are there; the branch's older scripts/dev/draw.mjs shows them.

## Next, in order
1. The times named above, then hand 19, 20, 21, 06, 22 and 23 over in that order.
2. The new walk's 51 pictures (refs/vista/tour-7fbe0989...-0 and -1, read 10:55): after the cliffs the weakest are the first seconds of play, dusk in a storm, creatures that react.
3. The first seconds of play: the first picture has no mountain, no near tree and no flowers yet (performance works on the loading).
4. The crowded night by the Hearth on a phone, 15.7 ms, timed part by part 08:30: no single thing is to blame.
5. A horseshoe of falls; dusk in a storm (muddy: the light goes out while sun and moon change over).
