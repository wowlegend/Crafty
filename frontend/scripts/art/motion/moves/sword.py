"""The sword. Frames are the recording's, at 30 a second."""
from cut import Cut

BODY, PACK, WEAPON, BLADE = 'hero-warden', 'hero-sword', 'arm-militia-sword', (0.12, 0.79)
TWO = (-0.11, 0.34)     # the second fist under the first, while the recording's hands are close
CUTS = [
    Cut('ready', 'Sword_And_Shield_Idle_4', [(0, 0), (2533, 76)], loop=True, fps=30),
    Cut('light1', 'Sword_And_Shield_Slash_5', [(0, 12), (120, 16.2), (220, 21), (330, 25), (560, 45)], live=[[120, 220]], next=310, out=250, ahead=(0.62, 40, 240)),
    Cut('light2', 'Sword_And_Shield_Attack', [(0, 18), (110, 20.6), (200, 25), (330, 31), (560, 51)], live=[[110, 200]], next=300, out=240),
    Cut('light3', 'Sword_And_Shield_Slash_4', [(0, 31), (230, 39), (320, 44), (560, 53), (860, 73)], live=[[230, 320]], next=540, out=470, ahead=(0.5, 0, 260), up=0.6),
    Cut('heavy', 'Great_Sword_Slash_2', [(0, 4), (170, 12.5), (260, 16.5), (370, 23), (560, 29), (940, 54)], second=TWO, live=[[260, 370]], next=580, out=510, ahead=(0.5, 160, 380), then=(640, 'ready')),
    Cut('charge', 'Great_Sword_Slash_2', [(0, 10), (900, 12.5), (1800, 10)], second=TWO, loop=True, fps=30),
    Cut('charged', 'Great_Sword_High_Spin_Attack', [(0, 12), (200, 26), (300, 31.5), (400, 36), (620, 42), (1000, 56)], second=TWO, live=[[60, 160], [280, 400]], next=640, out=560, then=(700, 'ready')),
    Cut('dash', 'Sword_And_Shield_Attack', [(0, 13), (140, 20.6), (240, 25.5), (400, 32), (660, 51)], live=[[140, 240]], next=390, out=320, ahead=(1.2, 0, 300)),
    Cut('fall', 'Sword_And_Shield_Attack_2', [(0, 26), (240, 31.5), (330, 37), (560, 44), (900, 70)], live=[[240, 330]], next=600, out=540, air=False, up=0.35),
    Cut('counter', 'Sword_And_Shield_Attack_4', [(0, 6), (90, 13), (120, 15), (210, 20), (330, 24), (620, 39)], live=[[100, 210]], next=340, out=280, ahead=(0.6, 0, 200)),
    Cut('riposte', 'Thrust_Slash', [(0, 12.5), (150, 17.5), (230, 22.5), (400, 25), (520, 26)], live=[[150, 290]], next=480, out=420, ahead=(0.6, 60, 240), then=(420, 'ready'), lean=[(60, {'spine': (0, 0, 0)}), (150, {'spine': (0, 14, 0)}), (300, {'spine': (0, 14, 0)}), (420, {'spine': (0, 0, 0)})]),
    Cut('finish', 'K_sword_finish', [(0, 3.0), (270, 10.2), (380, 18.6), (820, 27.6), (1250, 52)], live=[[290, 390]], next=820, out=820, then=(820, 'ready')),
]
