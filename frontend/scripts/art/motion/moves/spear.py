"""The spear: it keeps a foe at the end of its reach. Thrusts from the hip and over the shoulder with both hands, a sweep, and a long lunge.
What has a K_ was made with NVIDIA Kimodo (made/), true thrusts where the recordings only have a sword's; it stoops, which `upright` takes out."""
from _two import carried
from cut import Cut

BODY, PACK, WEAPON, BLADE = 'hero-warden', 'hero-spear', 'arm-hunting-spear', (0.55, 0.9)
POLE = (0.36, 9)        # the left fist ahead on the shaft
UP = [(0, {'neck': (-9, 0, 0), 'head': (-13, 0, 0)}), (3000, {'neck': (-9, 0, 0), 'head': (-13, 0, 0)})]     # the eyes stay on the foe
LOW = [(0, {'chest': (6, -8, 0), 'spine': (4, -4, 0)}), (900, {'chest': (8, -10, 0), 'spine': (6, -5, 0)}), (1800, {'chest': (6, -8, 0), 'spine': (4, -4, 0)})]
CUTS = [
    *carried(POLE, spear=True),
    Cut('ready', 'Bayonet_Stab', [(0, 14), (1100, 15.2), (2200, 14)], loop=True, fps=30, second=POLE, pole=True),
    Cut('light1', 'Bayonet_Stab', [(0, 12), (115, 18), (210, 26), (330, 34), (560, 50)], second=POLE, pole=True, live=[[115, 210]], next=305, out=240, ahead=(0.7, 40, 210), then=(360, 'ready')),
    Cut('light2', 'K_spear_light2', [(0, 3.4), (110, 8.4), (170, 13.8), (220, 17.8), (400, 21), (560, 24)], second=POLE, pole=True, upright=24, live=[[110, 200]], next=300, out=240, then=(300, 'ready')),
    Cut('light3', 'K_spear_light3', [(0, 4.3), (220, 10.8), (285, 18), (365, 21.6), (560, 25), (860, 30)], second=POLE, pole=True, upright=24, live=[[225, 320]], next=530, out=460, then=(500, 'ready')),
    Cut('heavy', 'Great_Sword_Slash_4', [(0, 60), (275, 74), (380, 82.5), (600, 90), (950, 106)], second=(-0.3, 9), live=[[275, 380]], next=590, out=530, ahead=(0.5, 100, 380), then=(660, 'ready')),
    Cut('charge', 'Bayonet_Stab', [(0, 16), (900, 17), (1800, 16)], second=POLE, pole=True, loop=True, fps=30, lean=LOW),
    Cut('charged', 'Bayonet_Stab', [(0, 16), (180, 20), (320, 28), (620, 38), (1030, 56)], second=POLE, pole=True, live=[[180, 320]], next=630, out=570, ahead=(2.0, 40, 320), then=(700, 'ready')),
    Cut('dash', 'K_spear_dash', [(0, 4.8), (140, 12), (225, 19.4), (300, 20.6), (690, 21.6)], second=POLE, pole=True, upright=22, live=[[145, 255]], next=410, out=340, then=(330, 'ready')),
    Cut('fall', 'K_spear_fall', [(0, 3.4), (250, 8.4), (325, 14.4), (420, 19.2), (600, 22), (950, 28)], second=POLE, pole=True, upright=22, live=[[245, 345]], next=620, out=560, then=(560, 'ready')),
    Cut('counter', 'Great_Sword_High_Spin_Attack', [(0, 20), (100, 28), (215, 36), (340, 41), (640, 52)], second=(-0.3, 9), live=[[100, 215]], next=350, out=290, ahead=(0.9, 0, 210), then=(360, 'ready')),
    Cut('riposte', 'Bayonet_Stab', [(0, 15), (150, 19), (240, 27), (480, 35), (800, 50)], second=POLE, pole=True, live=[[150, 240]], next=490, out=430, ahead=(1.2, 30, 240), then=(500, 'ready')),
    Cut('finish', 'K_spear_finish', [(0, 2.4), (330, 13.2), (430, 19.8), (800, 28.2), (1250, 54)], second=(0.33, 0.48), live=[[340, 440]], next=800, out=800, then=(800, 'ready'), lean=UP),
]
