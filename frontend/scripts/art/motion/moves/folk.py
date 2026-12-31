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
    *turns(free=True),
]
HEALER = [
    loop('idle', 'Old_Man_Idle', 0, 120, mirror=True, free=True),
    walk('Female_Walk', 36, 1167, free=True),
    once('wave', 'Standing_Greeting', 20, 120, rate=1.35, free=True, then=(2050, 'idle')),
    loop('work', 'Pick_Fruit', 0, 186, free=True),       # at the end of her garden: a leaf from here, a leaf from there
    once('tend', 'Gathering_Objects', 0, 150, fps=20, free=True, then=(4500, 'idle')),
    *seat(free=True),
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
BODIES = [('hub-smith', 'hub-smith', SMITH), ('hub-guide', 'hub-guide', GUIDE), ('hub-merchant', 'hub-merchant', MERCHANT), ('hub-healer', 'hub-healer', HEALER), ('hub-captain', 'hub-captain', CAPTAIN), ('hub-kid', 'hub-kid', KID),
          ('mob-settler-a', 'mob-settler-a', A_SETTLER), ('mob-settler-b', 'mob-settler-b', B_SETTLER)]
BLADE = (0.12, 0.3)
