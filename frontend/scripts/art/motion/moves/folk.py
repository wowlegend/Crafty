"""What the people of the Hearth do, and those met on the road: stand as themselves, walk, wave as you come up, and work at their trade.
Each has their own recordings, so that no two stand alike."""
from _monster import always, reactions
from cut import Cut


def loop(name, src, a, b, fps=15, **k):
    return Cut(name, src, [(0, a), (round((b - a) / 30 * 1000), b)], loop=True, fps=fps, **k)


def walk(src, n, ms, **k):
    return Cut('stroll', src, [(0, 0), (ms, n - 1)], loop=True, gait=True, fps=30, **k)


def once(name, src, a, b, rate=1.0, fps=30, **k):
    return Cut(name, src, [(0, a), (round((b - a) / 30 * 1000 / rate), b)], fps=fps, **k)


def seat(**k):
    """Down onto a bench behind them, and up again: the feet stay where they stood."""
    return [
        Cut('sitDown', 'Stand_To_Sit', [(0, 4), (1900, 61)], fps=20, still='own', seat=0.65, **k),
        Cut('sit', 'Sitting_Idle_3', [(0, 0), (4300, 129)], loop=True, fps=10, still='sitDown', seat=0.65, **k),
        Cut('rise', 'Sit_To_Stand', [(0, 10), (1700, 61)], fps=20, still='sit', seat=0.65, then=(1200, 'idle'), **k),
    ]


def turns(**k):
    """Round on the spot, a step with each foot (motion/life.ts turns the body as they do)."""
    return [Cut('turnL', 'Left_Turn_90', [(0, 3), (800, 27)], fps=30, turned=True, **k), Cut('turnR', 'Left_Turn_90', [(0, 3), (800, 27)], fps=30, mirror=True, turned=True, **k)]


STRUCK, UP = {'hand_R': (44, 0, 0)}, {'hand_R': (26, 0, 0)}
SMITH = [
    loop('idle', 'Dwarf_Idle', 0, 133),
    walk('Standard_Walk', 36, 1167),
    once('wave', 'Waving', 20, 120, rate=1.3, mirror=True, then=(2100, 'idle')),
    # One full blow on the anvil in front of her, and the hammer's own bounce, then up again from the hips.
    Cut('work', 'Standing_Melee_Attack_Downward', [(0, 16), (520, 19), (690, 23.4), (770, 25.2), (870, 24.8), (970, 25.2), (1150, 24.6), (1700, 16)], loop=True, fps=30, face=-9,
        lean=[(0, {}), (640, {}), (770, STRUCK), (870, UP), (970, STRUCK), (1150, UP), (1500, {}), (1700, {})]),
    once('fidget', 'Wiping_Sweat', 0, 79, then=(2200, 'idle')),
    once('talk', 'Standing_Arguing', 40, 200, fps=20, then=(4900, 'idle')),
    once('nod', 'Head_Nod_Yes', 0, 60, fps=20, then=(1500, 'idle')),
    once('cheer', 'Cheering', 0, 87, then=(2600, 'idle')),       # both fists, hammer and all
    *turns(),
]
# He holds his pike upright at his side, whatever the rest of him does.
STAFF = (-0.36, 1.045, 0.17)
GUIDE = [
    loop('idle', 'Old_Man_Idle', 0, 120, staff=STAFF),
    walk('Standard_Walk', 36, 1250, staff=(-0.36, 1.10, 0.22), lean=always(1250, {'spine': (5, 0, 0), 'chest': (6, 0, 0), 'neck': (-5, 0, 0)})),
    once('wave', 'Waving', 20, 120, rate=1.15, mirror=True, staff=STAFF, then=(2400, 'idle')),
    once('fidget', 'Look_Around', 0, 134, staff=STAFF, then=(4000, 'idle')),
    *seat(staff=STAFF),
    once('cheer', 'Standing_Cheering_2', 24, 62, rate=0.75, mirror=True, staff=STAFF, then=(1450, 'idle')),
    *turns(staff=STAFF),
]
MERCHANT = [
    loop('idle', 'Happy_Idle', 0, 88, free=True),
    walk('Happy_Walk', 34, 1100, free=True),
    once('wave', 'Waving', 20, 120, rate=1.35, free=True, then=(2050, 'idle')),
    once('fidget', 'Laughing', 0, 130, free=True, then=(3700, 'idle')),
    loop('work', 'Counting_2', 40, 145, free=True),      # what is on his counter, piece by piece
    once('talk', 'Talking_2', 50, 225, fps=20, free=True, then=(5300, 'idle')),
    once('nod', 'Agreeing', 26, 110, fps=20, free=True, then=(2300, 'idle')),
    once('cheer', 'Joyful_Jump', 0, 56, free=True, then=(1650, 'idle')),       # all of him, pack and pan
    *turns(free=True),
]
HEALER = [
    loop('idle', 'Old_Man_Idle', 0, 120, mirror=True, free=True),
    walk('Female_Walk', 36, 1167, free=True),
    once('wave', 'Standing_Greeting', 20, 120, rate=1.35, free=True, then=(2050, 'idle')),
    loop('work', 'Pick_Fruit', 0, 186, free=True),       # at the end of her garden: a leaf from here, a leaf from there
    once('tend', 'Gathering_Objects', 0, 150, fps=20, free=True, then=(4500, 'idle')),
    *seat(free=True),
    Cut('cheer', 'Clapping', [(0, 0), (1000, 35), (1030, 0), (2030, 35), (2060, 0), (2900, 28)], fps=30, free=True, then=(2600, 'idle')),
    *turns(free=True),
]
# The old captain at the cove: a stick in his right hand, a peg under him, and a tale for whoever comes.
STICK = (-0.33, 0.90, 0.20)
CAPTAIN = [
    loop('idle', 'Dwarf_Idle', 0, 133, staff=STICK),
    once('wave', 'Waving', 20, 120, rate=1.2, mirror=True, staff=STICK, then=(2300, 'idle')),
    once('fidget', 'Looking_Around', 0, 130, staff=STICK, then=(3700, 'idle')),
    loop('talk', 'Talking_2', 50, 225, staff=STICK),
    *turns(staff=STICK),
]
A_SETTLER = [
    loop('idle', 'Neutral_Idle', 90, 210, mirror=True, free=True),
    walk('Standard_Walk', 36, 1167, free=True),
    Cut('runF', 'Slow_Run', [(0, 0), (733, 22)], loop=True, gait=True, fps=30, free=True),
    once('wave', 'Waving', 20, 120, rate=1.35, free=True, then=(2050, 'idle')),
    once('fidget', 'Wiping_Sweat', 0, 79, free=True, then=(2200, 'idle')),
    *reactions(0, 0),
    Cut('die', 'Standing_React_Death_Backward', [(0, 12), (300, 30), (900, 60), (1300, 84)], free=True),
    *turns(free=True),
]
B_SETTLER = [
    loop('idle', 'Breathing_Idle', 0, 120, free=True),
    walk('Female_Walk', 36, 1100, free=True),
    *A_SETTLER[2:],
]
# The tea pedlar, bent a little under his shop: he bows to whoever greets him.
STOOPS = {'spine': (9, 0, 0), 'neck': (-7, 0, 0)}
C_SETTLER = [
    loop('idle', 'Old_Man_Idle', 0, 120, mirror=True, free=True),
    walk('Standard_Walk', 36, 1120, free=True, lean=[(0, STOOPS), (1120, STOOPS)]),
    A_SETTLER[2],
    once('wave', 'Quick_Informal_Bow', 4, 78, rate=0.95, free=True, then=(2350, 'idle')),
    once('fidget', 'Look_Around', 0, 134, rate=1.0, free=True, then=(4200, 'idle')),
    *A_SETTLER[5:],
]
# The singer, who can't stand still: a stretch, and a skip in her walk.
D_SETTLER = [
    loop('idle', 'Happy_Idle', 0, 88, mirror=True, free=True),
    walk('Happy_Walk', 34, 1000, free=True),
    A_SETTLER[2],
    once('wave', 'Waving', 20, 120, rate=1.5, mirror=True, free=True, then=(1850, 'idle')),
    once('fidget', 'Arm_Stretching', 0, 230, rate=1.25, free=True, then=(5700, 'idle')),
    loop('sing', 'Swing_Dancing_4', 0, 74, fps=30, free=True),  # the hero's jig (dances.py), of which hers is the tune
    *A_SETTLER[5:],
]
# Tansy, seven: she skips where others walk, squats down to the cat, and has a rail for a sword.
KID = [
    loop('idle', 'Happy_Idle', 0, 88),
    walk('Happy_Walk', 34, 760),
    Cut('runF', 'Run_Forward_2', [(0, 0), (620, 27)], loop=True, gait=True, fps=30),
    once('wave', 'Waving', 20, 120, rate=1.6, mirror=True, then=(1700, 'idle')),
    once('fidget', 'Look_Around', 0, 134, rate=1.5, then=(2600, 'idle')),
    once('talk', 'Excited', 20, 150, fps=24, then=(3900, 'idle')),
    once('leap', 'Joyful_Jump', 0, 56, then=(1650, 'idle')),
    once('slash', 'Stable_Sword_Outward_Slash', 6, 48, rate=1.35, then=(820, 'idle')),
    once('backhand', 'Stable_Sword_Inward_Slash', 6, 48, rate=1.35, then=(820, 'idle')),
    Cut('sitDown', 'Standing_To_Crouched', [(0, 0), (700, 19)], fps=24, still='own'),
    Cut('sit', 'Crouching_Idle', [(0, 0), (2530, 75)], loop=True, fps=10, still='sitDown'),
    Cut('rise', 'Standing_To_Crouched', [(0, 19), (650, 0)], fps=24, still='sit', then=(400, 'idle')),
    *turns(),
]
# Fern, who mends the cart and whatever else in the village is made of wood.
SEES = {'hand_R': (40, 0, 0), 'neck': (6, 0, 16), 'chest': (4, 6, 0)}
MOTHER = [
    loop('idle', 'Neutral_Idle', 90, 210),
    walk('Female_Walk', 36, 1070),
    once('wave', 'Waving', 20, 120, rate=1.4, mirror=True, then=(1980, 'idle')),
    # Three true knocks from the elbow, and a look along it.
    Cut('work', 'Standing_Melee_Attack_Downward', [(0, 25.0), (260, 22.8), (420, 24.0), (490, 25.2), (560, 24.9), (790, 22.9), (940, 24.0), (1010, 25.2), (1080, 24.9), (1310, 22.6), (1460, 24.0), (1530, 25.2), (1620, 25.0), (2000, 25.1), (3000, 25.1), (3400, 25.0)], loop=True, fps=30, face=-9,
        lean=[(0, UP), (420, {}), (490, STRUCK), (560, UP), (780, {}), (940, {}), (1010, STRUCK), (1080, UP), (1300, {}), (1460, {}), (1530, STRUCK), (1620, UP), (2000, SEES), (2900, SEES), (3400, UP)]),
    once('fidget', 'Wiping_Sweat', 0, 79, then=(2200, 'idle')),
    once('talk', 'Talking_2', 50, 225, fps=20, then=(5300, 'idle')),
    once('nod', 'Head_Nod_Yes', 0, 60, fps=20, then=(1500, 'idle')),
    once('cheer', 'Fist_Pump_2', 12, 66, then=(1550, 'idle')),
    *turns(),
]
# Odo: grain out of the pouch for the hens, a peg here and a peg there on the washing line, and a hand up for everybody.
FATHER = [
    loop('idle', 'Breathing_Idle', 0, 120, mirror=True, free=True),
    walk('Standard_Walk', 36, 1240, free=True),
    once('wave', 'Standing_Greeting', 20, 120, rate=1.2, mirror=True, free=True, then=(2300, 'idle')),
    # On his knees: a hand into the pouch, and the grain out in an arc, first to one side and then the other.
    Cut('feed', 'Dig_And_Plant_Seeds', [(0, 2), (700, 10), (1150, 23), (1500, 24), (2300, 8), (3000, 3), (3700, 12), (4150, 23), (4500, 24), (5300, 6), (6000, 2)], loop=True, fps=20, free=True,
        lean=[(0, {'spine': (0, 14, 0), 'neck': (0, -8, 0)}), (700, {'spine': (0, 18, 0), 'neck': (0, -10, 0)}), (1500, {'spine': (0, -20, 0), 'neck': (-14, 0, 0)}), (2300, {'spine': (0, -8, 0), 'neck': (-10, 0, 0)}), (3700, {'spine': (0, 16, 0), 'neck': (0, -8, 0)}), (4500, {'spine': (0, 4, 0), 'neck': (-14, 6, 0)}), (6000, {'spine': (0, 14, 0), 'neck': (0, -8, 0)})]),
    loop('work', 'Pick_Fruit', 0, 186, mirror=True, free=True),
    once('fidget', 'Laughing', 0, 130, free=True, then=(3700, 'idle')),
    once('call', 'Standing_Yell_2', 24, 78, free=True, then=(1500, 'idle')),
    once('talk', 'Talking_2', 50, 225, fps=20, mirror=True, free=True, then=(5300, 'idle')),
    once('nod', 'Agreeing', 26, 110, fps=20, free=True, then=(2300, 'idle')),
    once('cheer', 'Standing_Cheering_2', 20, 66, rate=0.8, free=True, then=(1600, 'idle')),
    *turns(free=True),
]
BODIES = [('hub-smith', 'hub-smith', SMITH), ('hub-guide', 'hub-guide', GUIDE), ('hub-merchant', 'hub-merchant', MERCHANT), ('hub-healer', 'hub-healer', HEALER), ('hub-captain', 'hub-captain', CAPTAIN), ('hub-kid', 'hub-kid', KID), ('hub-mother', 'hub-mother', MOTHER), ('hub-father', 'hub-father', FATHER),
          ('mob-settler-a', 'mob-settler-a', A_SETTLER), ('mob-settler-b', 'mob-settler-b', B_SETTLER), ('mob-settler-c', 'mob-settler-c', C_SETTLER), ('mob-settler-d', 'mob-settler-d', D_SETTLER)]
BLADE = (0.12, 0.3)
