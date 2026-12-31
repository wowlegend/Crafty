"""What a hero dances (src/game/dances.ts), each a loop that comes back to where it began. Both hands are empty."""
from cut import Cut

BODY, PACK = 'hero-warden', 'hero-dances'


def loop(name, src, a, b, **more):
    return Cut(f'dance.{name}', src, [(0, a), (round((b - a) / 30 * 1000), b)], loop=True, fps=30, free=True, **more)


CUTS = [
    loop('jig', 'Swing_Dancing_4', 0, 74),
    loop('twist', 'Silly_Dancing_2', 0, 163),
    loop('hen', 'Chicken_Dance', 0, 143),
    loop('shuffle', 'Shuffling', 0, 225),
    loop('roof', 'Hip_Hop_Dancing_15', 0, 123),
    loop('fox', 'Ginga_Variation_1', 0, 106),
    loop('golem', 'Robot_Hip_Hop_Dance', 0, 463),
    loop('floor', 'Breakdance_Footwork_1', 0, 95),
    loop('top', 'Head_Spinning', 0, 25),
]
