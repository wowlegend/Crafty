"""Make the game's packs of recorded moves: python3 make.py [husk sword ...], or with none all of moves/.

fetch.py gets the recordings first, and dog.py makes those of the beasts. Each move is cut from one (moves/<name>.py says which frames, and
when in the move each comes), fitted to the body's own skeleton (wear.py), stood on its feet, and packed (pack.py) into
src/motion/packs/<body>.bin, which src/motion/recordings.ts gives to its model. --table DIR also writes <body>.moves.json there: each blow's
times, the path of its edge and how far it steps, which is what a blow's timing and reach are tuned by.
"""
import argparse
import importlib
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
APP = HERE.parents[2]
sys.path[:0] = [str(HERE), str(HERE / 'moves')]
from body import Body  # noqa: E402
from cut import Made, slide  # noqa: E402
from pack import pack, table  # noqa: E402

args = argparse.ArgumentParser()
args.add_argument('moves', nargs='*')
args.add_argument('--out', type=Path, default=APP / 'src/motion/packs')
args.add_argument('--table', type=Path)
args = args.parse_args()
for name in args.moves or sorted(p.stem for p in (HERE / 'moves').glob('[!_]*.py')):
    m = importlib.import_module(name)
    for model, out, *own in getattr(m, 'BODIES', [(m.BODY, m.PACK)] if hasattr(m, 'BODY') else []):
        body, made = Body(str(APP / f'src/render/models/{model}.glb')), {}
        for c in own[0] if own else m.CUTS:
            made[c.name] = Made(c, body, made)
        print(out, 'packed:', *pack(str(args.out / f'{out}.bin'), body, {k: d for k, d in made.items() if k not in getattr(m, 'UNPACKED', ())}))  # some are only made for others to be made of
        for k, d in made.items():
            print(f'  {k:10s} {d.ms[-1]:5.0f} ms, {d.root[-1, 2]:5.2f} m ahead, soles slip {slide(d)[0]:.2f} m/s')
        if args.table:
            (args.table / f'{out}.moves.json').write_text(json.dumps(table(made, m.BLADE), separators=(',', ':')))
