"""A body of the game, read from its own model: joints, their rest places (no joint has a rest turn: rig.py), and what stands on the
ground. Everything is in the game's metres, feet at 0, facing +z, its own left at +x."""
import json
import struct
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'sculpt'))
from rig import Rig  # noqa: E402


def read(path):
    raw = open(path, 'rb').read()
    n = struct.unpack('<I', raw[12:16])[0]
    return json.loads(raw[20:20 + n]), raw[28 + n:]


class Body(Rig):
    def __init__(self, path):
        super().__init__()
        self.path = str(path)
        doc, _ = read(path)
        nodes, joints = doc['nodes'], doc['skins'][0]['joints']
        up = {c: i for i, x in enumerate(nodes) for c in x.get('children', [])}
        at = {}

        def world(i):
            if i not in at:
                at[i] = np.array(nodes[i].get('translation', [0, 0, 0]), float) + (world(up[i]) if i in up else 0)
            return at[i]
        todo = list(joints)
        while todo:
            i = next(i for i in todo if up.get(i) not in todo)
            todo.remove(i)
            self.joint(nodes[i]['name'], nodes[up[i]]['name'] if up.get(i) in joints else None, world(i))
        self.floor = float(self.at('root')[1])      # a monster's origin stands above its feet (Character.lift)
        for i in range(len(self.pos)):
            self.pos[i] = self.pos[i] - [0, self.floor, 0]
        self.extras = doc['scenes'][0].get('extras', {})
        self.fists = {}
        for side, f in self.extras.get('fists', {}).items():
            self.fists[side] = (np.array(f['shaft'], float), np.array(f['edge'], float))

    def has(self, name):
        return name in self.names

    def length(self, *names):
        return sum(np.linalg.norm(self.at(a) - self.at(b)) for a, b in zip(names, names[1:]))
