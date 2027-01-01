# The look lab: quick pictures of any place at any hour, with no browser and no graphics card

Copy this folder to a scratch folder and set `LAB` to it and `CRAFTY` to `frontend/`; each script ends in `npm run draw` (scripts/dev/draw.mjs).
- `v2.sh name "x,y,z,lx,ly,lz" HOUR` one picture (`OVER=1` heights over the ground; `OLD=1` the land before the mountains were carved).
- `far4.sh name "pose" h1 h2 h3 h4` one place at four hours, long enough for the mountains on the horizon; `tiers.sh name "pose" hour` high beside low.
- `cave.sh`, `tower.sh`, `great.sh` a cave, the Tower, a great landmark; `sheet.sh a b ...` several on one sheet.
- On a rented Mac: push a branch with `[tour]` in the message (scripts/visual/tour.mjs) or `[price]` (scripts/perf/card-parts.mjs); `parts.py log` reads the timings.
- `count.sh name eye look HOUR` triangles and draws of one picture by pass, program and object, for the card's own lists too: twenty pictures on, when it knows what hides what. `plates.tsx` every small thing of the land near by, side by side (`NAMES=daisy,clover`, `FAR=1`).
