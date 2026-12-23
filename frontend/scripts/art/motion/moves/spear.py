"""The spear: it keeps a foe at the end of its reach. Thrusts from the hip with both hands, a sweep, and a long lunge."""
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
    Cut('light2', 'Great_Sword_Slash_3', [(0, 4), (110, 10), (200, 16.5), (330, 22), (560, 32)], second=(-0.3, 9), live=[[110, 200]], next=300, out=240, ahead=(0.4, 40, 210), then=(380, 'ready')),
    Cut('light3', 'Upward_Thrust', [(0, 12), (225, 19.5), (330, 25), (560, 30), (860, 40)], second=(-0.3, 0.4), live=[[225, 330]], next=530, out=460, ahead=(0.8, 80, 330), then=(600, 'ready')),
    Cut('heavy', 'Great_Sword_Slash_4', [(0, 60), (275, 74), (380, 82.5), (600, 90), (950, 106)], second=(-0.3, 9), live=[[275, 380]], next=590, out=530, ahead=(0.5, 100, 380), then=(660, 'ready')),
    Cut('charge', 'Bayonet_Stab', [(0, 16), (900, 17), (1800, 16)], second=POLE, pole=True, loop=True, fps=30, lean=LOW),
    Cut('charged', 'Bayonet_Stab', [(0, 16), (180, 20), (320, 28), (620, 38), (1030, 56)], second=POLE, pole=True, live=[[180, 320]], next=630, out=570, ahead=(2.0, 40, 320), then=(700, 'ready')),
    Cut('dash', 'Upward_Thrust', [(0, 15), (145, 20), (255, 25), (420, 29), (690, 38)], second=(-0.3, 0.4), live=[[145, 255]], next=410, out=340, ahead=(2.2, 0, 280), then=(460, 'ready')),
    Cut('fall', 'Great_Sword_Jump_Attack', [(0, 22), (240, 30), (340, 39), (620, 49), (950, 62)], second=(-0.3, 9), live=[[240, 340]], next=620, out=560, up=0.3, then=(560, 'ready')),
    Cut('counter', 'Great_Sword_High_Spin_Attack', [(0, 20), (100, 28), (215, 36), (340, 41), (640, 52)], second=(-0.3, 9), live=[[100, 215]], next=350, out=290, ahead=(0.9, 0, 210), then=(360, 'ready')),
    Cut('riposte', 'Bayonet_Stab', [(0, 15), (150, 19), (240, 27), (480, 35), (800, 50)], second=POLE, pole=True, live=[[150, 240]], next=490, out=430, ahead=(1.2, 30, 240), then=(500, 'ready')),
    Cut('finish', 'K_spear_finish', [(0, 2.4), (330, 13.2), (430, 19.8), (800, 28.2), (1250, 54)], second=(0.33, 0.48), live=[[340, 440]], next=800, out=800, then=(800, 'ready'), lean=UP),
]
