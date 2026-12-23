"""The iron sword: a smith's honest blade. A broad fuller, a swept steel guard with brass ends, oxblood leather on the grip."""
import numpy as np

from kit import Arm
from shape import blade, lathe, plate, rot, tube
from stuff import gold, leather, steel


def make():
    a = Arm('sword-iron')
    ys = [0.090, 0.130, 0.330, 0.520, 0.585, 0.660, 0.725, 0.765, 0.784]
    w = [0.0300, 0.0312, 0.0282, 0.0268, 0.0264, 0.0250, 0.0185, 0.0095, 0.0006]
    a.add(blade([dict(y=y, w=k, t=np.interp(y, [0.09, 0.7, 0.784], [0.0076, 0.0050, 0.0007]), e=min(0.0092, k * 0.62), f=0.0098 * np.interp(y, [0.09, 0.52, 0.60], [1, 0.78, 0.03]), d=0.0040 * np.interp(y, [0.09, 0.52, 0.60], [1, 1, 0])) for y, k in zip(ys, w)]),
          steel('#D6E0EA', '#6B7887', rough=0.24, hammer=0.12, scratch=0.45, groove='#8D9BAA', seed=11), sharp=9)
    dark = steel('#A5B2C0', '#4C5865', rough=0.32, hammer=0.4, scratch=0.4, seed=12)
    brass = gold('#F0B54C', '#8E5614', rough=0.24, hammer=0.3, seed=1)
    for s in (1, -1):
        a.add(tube([(0, 0.084, 0), (s * 0.036, 0.085, 0), (s * 0.072, 0.095, 0), (s * 0.106, 0.119, 0)], [0.0118, 0.0098, 0.0084, 0.0096], n=8, steps=9), dark, sharp=60)
        a.add(lathe([(0.0001, -0.0155), (0.0095, -0.0120), (0.0142, -0.0020), (0.0125, 0.0080), (0.0060, 0.0135), (0.0001, 0.0170)], 12).at(s * 0.111, 0.123, 0, rot(0, 0, -s * 50)), brass, sharp=60)
    a.add(plate([(-0.021, 0.066), (0.021, 0.066), (0.0300, 0.078), (0.0265, 0.098), (0.0120, 0.112), (-0.0120, 0.112), (-0.0265, 0.098), (-0.0300, 0.078)], 0.0145, 0.0038), dark, sharp=20)
    for s in (1, -1):
        a.add(plate([(0.0100 * np.sin(t), 0.086 + 0.0125 * np.cos(t)) for t in -np.arange(4) * np.pi / 2], 0.0030, 0.0024, z=s * 0.0165), brass, sharp=20)
    a.add(lathe([(0.0142, -0.092), (0.0174, -0.068), (0.0162, -0.030), (0.0182, 0.006), (0.0168, 0.044), (0.0172, 0.068)], 14, squash=0.88), leather('#A63A33', '#3C0F0E', pitch=0.0165, rise=0.0019, seed=1, wire='#E9B75A'), sharp=60)
    for y in (0.056, -0.098):
        a.add(lathe([(0.0172, y), (0.0208, y + 0.003), (0.0208, y + 0.008), (0.0172, y + 0.011)], 14, squash=0.9), brass, sharp=35)
    a.add(plate([(0.0255 * np.sin(t), -0.120 + 0.0255 * np.cos(t)) for t in -np.arange(16) * np.pi / 8], 0.0120, 0.0052), dark, sharp=25)
    for s in (1, -1):
        a.add(plate([(0.0115 * np.sin(t), -0.120 + 0.0115 * np.cos(t)) for t in -np.arange(12) * np.pi / 6], 0.0026, 0.0020, z=s * 0.0130), brass, sharp=25)
    return a
