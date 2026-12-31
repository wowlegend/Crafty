"""What many-legged characters share: planar legs of three segments, reached by their tips. The game steps the spiders' own
(src/render/crawling.ts), so they bring no clips.

A leg rests in the upright plane through its hip along its own outward direction, and is always posed in the upright plane
through its hip and its tip. All three segments turn about that plane's normal, so no knee can flip, wherever the tip goes."""
import numpy as np
from scipy.spatial.transform import Rotation

from rig import ease, frame
from sdf import V

UP = V(0, 1, 0)


def unit(v):
    return v / max(np.linalg.norm(v), 1e-9)


class Leg:
    """azimuth: degrees from +X (its left side) toward +Z. knee, ankle: (metres out from the hip, height). tip: metres out."""

    def __init__(self, name, hip, azimuth, knee, ankle, tip, phase=0.0, tip_y=0.012):
        self.name, self.hip, self.phase = name, V(hip), phase
        a = np.radians(azimuth)
        self.out = V(np.cos(a), 0, np.sin(a))
        place = lambda r, y: V(self.hip[0], y, self.hip[2]) + self.out * r  # noqa: E731
        self.knee, self.ankle, self.tip = place(*knee), place(*ankle), place(tip, tip_y)
        self.lengths = [np.linalg.norm(q - p) for p, q in ((self.hip, self.knee), (self.knee, self.ankle), (self.ankle, self.tip))]
        d = unit(self.tip - self.ankle)
        self.toe = (d @ self.out, d[1])
        n = np.cross(self.out, UP)
        self.rest = [frame(q - p, n) for p, q in ((self.hip, self.knee), (self.knee, self.ankle), (self.ankle, self.tip))]
        self.bones = [f'{part}{name}' for part in ('femur', 'tibia', 'tarsus')]

    def mirrored(self, name, phase):
        m = Leg.__new__(Leg)
        m.__dict__.update(self.__dict__)
        flip = V(-1, 1, 1)
        m.name, m.phase, m.bones = name, phase, [f'{part}{name}' for part in ('femur', 'tibia', 'tarsus')]
        m.hip, m.knee, m.ankle, m.tip, m.out = (v * flip for v in (self.hip, self.knee, self.ankle, self.tip, self.out))
        n = np.cross(m.out, UP)
        m.rest = [frame(q - p, n) for p, q in ((m.hip, m.knee), (m.knee, m.ankle), (m.ankle, m.tip))]
        return m

    def joints(self, rig, parent):
        for b, par, at in zip(self.bones, (parent, *self.bones), (self.hip, self.knee, self.ankle)):
            rig.joint(b, par, at)

    def reach(self, p, tip, toe=None):
        """Stand the tip at a place. toe: which way the last segment points, (outward, up); at rest its own."""
        a, b, c = self.lengths
        tip = V(tip)
        BR = p.world(p.rig.names[p.rig.parent[p.rig.i(self.bones[0])]])[0]
        hip = p.world(self.bones[0])[1]
        flat = (tip - hip) * [1, 0, 1]
        # A tip that comes close to its hip keeps the leg's own outward direction.
        o = unit(flat + BR @ self.out * [1, 0, 1] * 0.05)
        ex, uy = self.toe if toe is None else toe
        last = unit(o * ex + UP * uy)
        straight = unit(tip - hip)
        full = (a + b) * 0.985
        if np.linalg.norm(tip - c * last - hip) > full:  # stretched: the last segment swings into line with the leg
            lo, hi = 0.0, 1.0
            for _ in range(14):
                k = (lo + hi) / 2
                lo, hi = (k, hi) if np.linalg.norm(tip - c * unit(last * (1 - k) + straight * k) - hip) > full else (lo, k)
            last = unit(last * (1 - hi) + straight * hi)
        n = np.cross(o, UP)
        # The tip can sit off the plane by a hair (the bias above): lay the last segment in the plane of what remains.
        ankle = tip - c * last
        x = ankle - hip
        L = np.clip(np.linalg.norm(x), abs(a - b) + 0.01, full)
        x = unit(x)
        n = unit(n - x * (n @ x))
        ca = np.clip((a * a + L * L - b * b) / (2 * a * L), -1, 1)
        knee = hip + x * (a * ca) + np.cross(n, x) * (a * np.sqrt(1 - ca * ca))
        ankle = hip + x * L
        parent = BR
        for bone, rest, d in zip(self.bones, self.rest, (knee - hip, ankle - knee, last)):
            W = frame(d, n) @ rest.T
            p.R[p.rig.i(bone)] = parent.T @ W
            parent = W
        return p

    def fold(self, p, femur, tibia, tarsus):
        """Turn the segments in the leg's plane from rest, in degrees: positive curls down and in."""
        axis = np.cross(UP, self.out)
        for bone, a in zip(self.bones, (femur, tibia, tarsus)):
            p.R[p.rig.i(bone)] = Rotation.from_rotvec(axis * np.radians(a)).as_matrix()
        return p


def crawl(legs, p, tips=None, toes=None):
    """Hold every tip on its place on the ground, moved by tips[name]. Call it after the body is posed."""
    for leg in legs:
        leg.reach(p, leg.tip + V((tips or {}).get(leg.name, (0, 0, 0))), (toes or {}).get(leg.name))
    return p


def scuttle(phase, travel, lift, duty):
    """One tip in the gait: (z, y). It holds the ground at walking speed, then snaps to its next foothold."""
    f = phase % 1.0
    if f < duty:
        return travel * (0.5 - f / duty), 0.0
    u = (f - duty) / (1 - duty)
    return travel * (ease(u) - 0.5), lift * np.sin(np.pi * u ** 0.8)
