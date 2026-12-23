"""The axe: one hand swings it and the other comes to it for the big ones. A chop, a backhand and a chop to the ground, as one fighter threw them."""
from cut import Cut

BODY, PACK, WEAPON, BLADE = 'hero-warden', 'hero-axe', 'arm-reaver', (0.42, 0.67)
TWO = (-0.24, 0.36)
CUTS = [
    Cut('ready', 'Standing_Melee_Attack_Horizontal', [(0, 0), (1300, 3), (2600, 0)], loop=True, fps=30, second=TWO),
    Cut('light1', 'Standing_Melee_Combo_Attack_Ver._2', [(0, 14), (145, 26), (265, 34), (400, 40), (670, 46)], second=TWO, live=[[145, 265]], next=370, out=300, ahead=(0.5, 40, 270), then=(470, 'ready')),
    Cut('light2', 'Standing_Melee_Combo_Attack_Ver._2', [(0, 40), (130, 46), (240, 52.5), (400, 57), (780, 62)], second=TWO, live=[[130, 240]], next=360, out=290, ahead=(0.4, 40, 250), then=(380, 'ready')),
    Cut('light3', 'Standing_Melee_Combo_Attack_Ver._2', [(0, 63), (275, 76), (385, 81.5), (680, 91), (1030, 116)], second=TWO, live=[[275, 385]], next=650, out=570, ahead=(0.3, 100, 390), up=0.5),
    Cut('heavy', 'Standing_Melee_Attack_360_High', [(0, 10), (310, 27.5), (440, 34.5), (700, 45), (1130, 70)], second=TWO, live=[[310, 440]], next=700, out=610, ahead=(0.6, 100, 440)),
    Cut('charge', 'Standing_Melee_Attack_Downward', [(0, 17), (900, 18.5), (1800, 17)], second=TWO, loop=True, fps=30),
    Cut('charged', 'Standing_Melee_Run_Jump_Attack', [(0, 32), (240, 48.5), (380, 54), (740, 66), (1240, 108)], second=TWO, live=[[240, 380]], next=770, out=680, up=0.45, then=(860, 'ready')),
    Cut('dash', 'Standing_Melee_Attack_360_Low', [(0, 13), (170, 25), (290, 32), (470, 42), (790, 64)], second=TWO, live=[[170, 290]], next=470, out=390, ahead=(1.6, 0, 340), then=(480, 'ready')),
    Cut('fall', 'Standing_Melee_Run_Jump_Attack', [(0, 43), (290, 49.5), (400, 54), (720, 66), (1200, 108)], second=TWO, live=[[290, 400]], next=720, out=650, up=0.2, then=(840, 'ready')),
    Cut('counter', 'Standing_Melee_Attack_Horizontal', [(0, 14), (120, 24), (250, 31), (400, 38), (750, 60)], second=TWO, live=[[120, 250]], next=410, out=340, ahead=(1.0, 0, 240), then=(480, 'ready')),
    Cut('riposte', 'Standing_Melee_Attack_Downward', [(0, 17), (180, 23.5), (290, 27.5), (560, 36), (860, 54)], second=TWO, live=[[180, 290]], next=580, out=500, ahead=(0.7, 60, 290), then=(600, 'ready')),
    Cut('finish', 'K_axe_finish', [(0, 3.0), (340, 13.2), (460, 21.0), (780, 28.2), (1250, 52)], live=[[380, 470]], next=780, out=780, then=(780, 'ready')),
]
