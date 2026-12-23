"""A recorded move: every bone's turn from a T-pose and its place, 30 a second, in the recording's own metres (npz from fetch.py)."""
import os
from pathlib import Path

import numpy as np

MADE = Path(__file__).resolve().parent / 'made'  # moves nobody recorded, made from words and key poses for the hands (NVIDIA Kimodo)
HOME = Path(os.environ.get('MOTION_HOME', Path.home() / '.cache/crafty-motion'))
SWAP = [('Left', 'Right')]
FLIP = np.diag([-1.0, 1, 1])


def orth(M):
    u, _, v = np.linalg.svd(M)
    return u @ np.diag([1, 1, np.linalg.det(u @ v)]) @ v


class Source:
    def __init__(self, name, mirror=False, home=HOME):
        made = MADE / f'{name}.npz'
        d = np.load(made if made.exists() else Path(home) / f'{name}.npz')
        self.name = name
        self.bones = [str(b) for b in d['bones']]
        self.R, self.P, self.rest = d['R'].astype(float), d['P'].astype(float), d['rest'].astype(float)
        if mirror:
            other = [self.bones.index(b.replace('Left', '#').replace('Right', 'Left').replace('#', 'Right')) for b in self.bones]
            self.R = FLIP @ self.R[:, other] @ FLIP
            self.P = self.P[:, other] * [-1, 1, 1]
            self.rest = self.rest[other] * [-1, 1, 1]
        self.ix = {b: i for i, b in enumerate(self.bones)}
        self.n = len(self.R)
        self.seconds = (self.n - 1) / 30

    def at(self, frame):
        """{bone: (turn from rest, place)} at a frame that need not be whole."""
        f = float(np.clip(frame, 0, self.n - 1))
        a = min(int(f), self.n - 2)
        u = f - a
        R = self.R[a] * (1 - u) + self.R[a + 1] * u
        P = self.P[a] * (1 - u) + self.P[a + 1] * u
        return Frame(self, R, P)

    def turned(self, deg):
        """The whole recording turned about the up axis: many begin at a slant."""
        c, s = np.cos(np.radians(deg)), np.sin(np.radians(deg))
        Y = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
        self.R = Y @ self.R
        self.P = self.P @ Y.T
        return self


class Frame:
    def __init__(self, src, R, P):
        self.src, self._R, self._P = src, R, P

    def about(self, rad, x, z):
        """Turn the whole body about the upright through (x, z)."""
        c, s = np.cos(rad), np.sin(rad)
        Y, at = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]), np.array([x, 0, z])
        self._R, self._P = Y @ self._R, (self._P - at) @ Y.T + at

    def R(self, bone):
        return orth(self._R[self.src.ix[bone]])

    def P(self, bone):
        return self._P[self.src.ix[bone]]
