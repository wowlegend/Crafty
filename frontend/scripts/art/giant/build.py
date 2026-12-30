"""Build the giant: its meshes, its pictures and src/missions/giant/solids.ts, all from src/missions/giant/plan.ts.

    CRAFTY_LIBRARY=<folder> python3 -I frontend/scripts/art/giant/build.py [--quick] [--only A,B] [--out DIR]     (numpy, scipy, pillow, gcc, Node 24)

80 seconds; `--quick` draws the pictures at half size in 30, and `--only A,B` leaves the other limbs out: neither is the game's, so both go to
a folder of their own, which is said, unless --out names one. The same input gives the same bytes on one machine. CRAFTY_LIBRARY is the surface
library (textures/ and leaves/; NOTICE says what is taken from it), NODE24 a node that runs .ts. See it with `npm run draw`,
from a scene that calls loadGiantBody (src/missions/giant/body.ts), as gold.ts does.

kit.py is the bench (noise, the patch that is both mesh and picture, atlases), crab.py the animal, land.py the ground, props.py
what stands on it, leaf.py the green, glow.py what gives light, scene.py where everything goes, pack.mjs the file. Then gold.ts lays the gold in the new model's cracks."""
import json
import os
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit  # noqa: E402
import crab  # noqa: E402
import glow  # noqa: E402
import land  # noqa: E402
import leaf  # noqa: E402
import props  # noqa: E402
import scene  # noqa: E402
from shellform import Form  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
NODE = os.environ.get('NODE24', 'node')


def solids(rows, to):
    lines = ''.join(f"  {{ kind: '{k}', x: {p[0]:.2f}, y: {p[1]:.2f}, z: {p[2]:.2f}, r: {r:.2f}, h: {h:.2f} }},\n" for k, p, r, h in rows)
    with open(os.path.join(to, 'solids.ts'), 'w') as f:
        f.write(f"""// solids.ts: what stands on the giant's back and stops a player: palms, boulders, driftwood. `x, y, z` is the foot's middle in
// the giant's frame, `r` how wide it is and `h` how tall. Written by scripts/art/giant/build.py with the model, so the two agree.

export interface Solid {{ kind: 'palm' | 'rock' | 'wood'; x: number; y: number; z: number; r: number; h: number }}

export const SOLIDS: readonly Solid[] = [
{lines}];
""")


def main():
    quick = '--quick' in sys.argv
    only = sys.argv[sys.argv.index('--only') + 1].split(',') if '--only' in sys.argv else None
    game = os.path.join(HERE, '../../../src/missions/giant')
    own = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else tempfile.mkdtemp(prefix='crafty-giant-') if quick or only else None
    out = own or os.path.join(game, 'model')
    print(f'into {out}')
    tmp = os.path.join(tempfile.gettempdir(), 'crafty-giant-parts')
    if not os.path.isdir(os.path.join(kit.LIB, 'textures')):
        sys.exit('CRAFTY_LIBRARY must name the folder of the surface library')
    plan = json.loads(subprocess.check_output([NODE, os.path.join(HERE, 'numbers.mjs')]))
    q = 0.5 if quick else 1.0
    t0 = time.time()
    chitin = kit.Atlas('chitin', int(2048 * q))
    form = Form(plan)
    chitin.fit([crab.want, crab.want_body, glow.want], 50 * q)
    parts = crab.limbs(chitin, q, only) + [crab.rim(chitin, form), crab.belly(chitin, form), crab.face(chitin, form)] + crab.mouthparts(chitin, form)
    print(f'limbs {time.time() - t0:.1f}s')
    ground = kit.Atlas('land', int(2048 * q))
    land.strips(ground)
    print(f'strips {time.time() - t0:.1f}s')
    grounds = land.ground(ground, form)
    parts += grounds
    props.rects(ground)
    props.paint_wood(ground)
    hill = scene.Hill(form, plan)
    sheet = leaf.sheet()
    parts += scene.stand(hill, sheet, ground) + scene.vines(hill, sheet) + props.barnacles(ground, [form.foot(b['r'], b['a']) for b in plan['BARNACLES']]) + props.petals(ground)
    land.settle(grounds, hill.solids)
    gems, sizes = glow.crystals(chitin, plan)
    light = glow.paint_gem(chitin)
    glow.eyes(chitin, parts)
    crusts, crack = props.crust(ground, sizes)
    parts += gems + crusts
    for i, c in enumerate(crusts):  # the light in its cracks: the same skin again, a finger's breadth out
        import numpy as np
        x, y, w, h = ground.at['crust']
        u, v = (c.uv[:, 0] * ground.W - x) / w, (c.uv[:, 1] * ground.H - y) / h
        parts.append(kit.Part(f'crack{i}', 'light', c.bone, c.v + c.n * 0.02, c.n, glow.light_uv('crack', np.clip(u, 0, 1), np.clip(v, 0, 1)), c.t))
    parts.append(glow.maw())
    parts += glow.druse(chitin, props.PETALS, props.PETAL_R)
    glow.light_sheet(light, crack, out)
    land.grain(out)
    sheet.save(os.path.join(out, 'leaf.color.webp'))
    print(f'ground {time.time() - t0:.1f}s')
    half = (int(1024 * q),) * 2
    total = chitin.save(out, quality=(79, 73, 70), sizes={'orm': half}) + ground.save(out, quality=(77, 82, 70), sizes={'normal': half, 'orm': half})
    kit.save_parts(parts, tmp, {})
    solids(hill.solids, own or game)
    subprocess.run([NODE, os.path.join(HERE, 'pack.mjs'), tmp, out], check=True)
    print(f'{time.time() - t0:.1f}s')


main()
