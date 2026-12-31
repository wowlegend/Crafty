"""Forge one arm, or several: python3 -I frontend/scripts/art/forge/build.py <name>[,<name>...] <folder> [--quick] [--png]
Needs Blender's module (pip install bpy==5.3.1 scipy pillow). --quick bakes a half-size picture, for looking at shapes."""
import importlib
import os
import sys

here = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [here, os.path.join(here, 'arms')]
import kit  # noqa: E402

if __name__ == '__main__':
    flags = [a for a in sys.argv[1:] if a.startswith('--')]
    names, folder = [a for a in sys.argv[1:] if not a.startswith('--')][:2]
    os.makedirs(folder, exist_ok=True)
    for name in names.split(','):
        arm = importlib.import_module(name.replace('-', '_')).make()
        kit.build(arm, os.path.join(folder, f'{name}.glb' if name.startswith(('sword-', 'wand', 'crate', 'lord-', 'rank-')) else f'arm-{name}.glb'), **(dict(scale=0.5) if '--quick' in flags else {}), save=folder if '--png' in flags else None)
