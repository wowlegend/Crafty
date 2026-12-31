"""The wild creatures on four legs, cut from the same dog as the beasts of the night, each by its own size and temper: a ram butts, a deer
fights with its antlers and its forehooves, a cat strikes with its paws, a newt winds from side to side as it goes and snaps. A small one's
legs go quicker, by the root of its height."""
from _beast import alert, calm, flat, keyed, reactions
from cut import Cut

HOUND = 0.90                    # where the hound's own hips stand, m
HOOVED = {'hips': 0.7, 'spine': 0.45, 'chest': 0.5, 'neck': 0.55, 'head': 0.6, 'tail': 0.6}


def butt(t, **more):
    """A step back with its chin on its chest, and its whole weight goes in behind the horns."""
    return keyed('gore',
                 (0, {}), (t(230), {'place': (0, -.06, -.24), 'chest': (5, 0, 0), 'neck': (14, 0, 0), 'head': (34, 0, 0), 'pawB_L': (0, 0, -.12)}),
                 (t(340), {'place': (0, -.09, -.30), 'chest': (7, 0, 0), 'neck': (18, 0, 0), 'head': (42, 0, 0), 'pawB_L': (0, 0, -.12)}),
                 (t(430), {'place': (0, .02, .20), 'chest': (0, 0, 0), 'neck': (12, 0, 0), 'head': (44, 0, 0), 'pawF_L': (0, .14, .30), 'pawF_R': (0, .08, .12)}),
                 (t(490), {'place': (0, -.04, .50), 'chest': (7, 0, 0), 'neck': (26, 0, 0), 'head': (34, 0, 0), 'pawF_L': (0, 0, .56), 'pawF_R': (0, .04, .42)}),
                 (t(560), {'place': (0, -.07, .44), 'chest': (4, 0, 0), 'neck': (-4, 0, 6), 'head': (8, 0, 10), 'pawF_L': (0, 0, .56), 'pawF_R': (0, 0, .46)}),
                 (t(720), {'place': (0, -.04, .34), 'neck': (6, 0, -4), 'head': (12, 0, -4), 'pawF_L': (0, 0, .56), 'pawF_R': (0, 0, .46)}),
                 (t(1100), {}), live=[[t(450), t(540)]], also=flat(t(1100), -20), next=t(620), out=t(760), hand='J', **more)


def rear(t, head, **more):
    """Up on its hind legs, and down: with its head (a ram) or with both forehooves (a deer). head: how far it nods as it lands."""
    return keyed('swipeR',
                 (0, {}), (t(130), {'place': (0, -.10, -.08), 'hips': (5, 0, 0), 'neck': (10, 0, 0), 'head': (8, 0, 0)}),
                 (t(300), {'place': (0, .04, -.10), 'hips': (-30, 0, 0), 'chest': (-8, 0, 0), 'neck': (10, 0, 0), 'head': (18, 0, 0), 'pawF_L': (0, .60, .10), 'pawF_R': (0, .46, .18)}),
                 (t(430), {'place': (0, .07, .02), 'hips': (-37, 0, 0), 'chest': (-10, 0, 0), 'neck': (16, 0, 0), 'head': (26, 0, 0), 'pawF_L': (0, .82, .20), 'pawF_R': (0, .74, .30)}),
                 (t(540), {'place': (0, -.10, .32), 'hips': (6, 0, 0), 'chest': (8, 0, 0), 'neck': (24, 0, 0), 'head': (head, 0, 0), 'pawF_L': (0, 0, .46), 'pawF_R': (0, 0, .54)}),
                 (t(620), {'place': (0, -.14, .30), 'hips': (4, 0, 0), 'chest': (8, 0, 0), 'neck': (18, 0, 0), 'head': (head * .4, 0, 0), 'pawF_L': (0, 0, .46), 'pawF_R': (0, 0, .54)}),
                 (t(800), {'place': (0, -.05, .22), 'neck': (6, 0, 0), 'pawF_L': (0, 0, .46), 'pawF_R': (0, 0, .54)}),
                 (t(1150), {}), live=[[t(510), t(580)]], also=flat(t(1150), -20), next=t(680), out=t(820), hand='J', **more)


def hook(t, **more):
    """Its antlers go down to the grass and come up through you, across."""
    return keyed('gore',
                 (0, {}), (t(240), {'place': (0, -.08, -.20), 'chest': (10, -6, 0), 'neck': (38, -10, 0), 'head': (26, -8, -8)}),
                 (t(350), {'place': (0, -.10, -.22), 'chest': (12, -8, 0), 'neck': (46, -14, 0), 'head': (32, -10, -12)}),
                 (t(440), {'place': (0, -.05, .22), 'chest': (6, 2, 0), 'neck': (40, 6, 0), 'head': (26, 6, 0), 'pawF_L': (0, .12, .30)}),
                 (t(510), {'place': (0, .01, .38), 'chest': (-6, 8, 0), 'neck': (8, 20, 0), 'head': (2, 16, 16), 'pawF_L': (0, 0, .44)}),
                 (t(620), {'place': (0, 0, .34), 'chest': (-5, 5, 0), 'neck': (-6, 12, 0), 'head': (-8, 8, 8), 'pawF_L': (0, 0, .44)}),
                 (t(1100), {}), live=[[t(420), t(540)]], also=flat(t(1100), -20), next=t(680), out=t(800), hand='J', **more)


def swat(name, side, t, **more):
    """A cat's paw: it sits back on its haunches, the paw goes up and out, and comes across with the claws in it."""
    s = 1 if side == 'L' else -1
    paw, other = f'pawF_{side}', f'pawF_{"R" if side == "L" else "L"}'
    return keyed(name,
                 (0, {}), (t(180), {'place': (-.05 * s, -.08, -.16), 'hips': (-6, 0, 0), 'chest': (-4, 6 * s, 0), 'neck': (6, 0, 0), 'head': (6, -4 * s, 0), 'jaw': (8, 0, 0), paw: (.10 * s, .22, .06)}),
                 (t(320), {'place': (-.08 * s, -.05, -.14), 'hips': (-14, 0, 0), 'chest': (-8, 14 * s, 6 * s), 'neck': (8, -8 * s, 0), 'head': (8, -6 * s, 0), 'jaw': (22, 0, 0), paw: (.24 * s, .52, .22), other: (0, 0, .04)}),
                 (t(410), {'place': (-.02 * s, -.05, .16), 'hips': (-8, 0, 0), 'chest': (0, 2 * s, 0), 'neck': (12, 0, 0), 'head': (6, 0, 6 * s), 'jaw': (30, 0, 0), paw: (.10 * s, .46, .62), other: (0, 0, .10)}),
                 (t(470), {'place': (.03 * s, -.09, .28), 'hips': (-2, 0, 0), 'chest': (6, -12 * s, -6 * s), 'neck': (14, 6 * s, 0), 'head': (4, 6 * s, 8 * s), 'jaw': (18, 0, 0), paw: (-.26 * s, .22, .62), other: (0, 0, .10)}),
                 (t(560), {'place': (.03 * s, -.10, .28), 'chest': (7, -12 * s, -4 * s), 'neck': (12, 6 * s, 0), 'head': (4, 4 * s, 4 * s), 'jaw': (6, 0, 0), paw: (-.18 * s, 0, .50), other: (0, 0, .10)}),
                 (t(720), {'place': (0, -.06, .20), 'neck': (6, 0, 0), paw: (-.06 * s, 0, .40), other: (0, 0, .10)}),
                 (t(1000), {}), live=[[t(390), t(490)]], also=flat(t(1000)), next=t(560), out=t(680), hand='J', **more)


def pounce(t, **more):
    """Low, its hindquarters gathered, and off the ground into the bite with both forepaws first."""
    return keyed('bite',
                 (0, {}), (t(220), {'place': (0, -.20, -.16), 'chest': (6, 0, 0), 'neck': (10, 0, 0), 'head': (-14, 0, 0), 'jaw': (10, 0, 0), 'tail0': (0, 14, 0)}),
                 (t(330), {'place': (0, -.22, -.18), 'hips': (4, 0, 0), 'chest': (6, 0, 0), 'neck': (10, 0, 0), 'head': (-14, 0, 0), 'jaw': (18, 0, 0), 'tail0': (0, -14, 0)}),
                 (t(420), {'place': (0, .10, .30), 'hips': (-18, 0, 0), 'chest': (-6, 0, 0), 'neck': (10, 0, 0), 'head': (-6, 0, 0), 'jaw': (38, 0, 0), 'pawF_L': (.04, .50, .56), 'pawF_R': (-.04, .42, .50)}),
                 (t(500), {'place': (0, .02, .56), 'hips': (-6, 0, 0), 'neck': (20, 0, 0), 'head': (8, 0, 8), 'jaw': (10, 0, 0), 'pawF_L': (.04, .20, .86), 'pawF_R': (-.04, .12, .80), 'pawB_L': (0, .05, .10), 'pawB_R': (0, .10, .16)}),
                 (t(590), {'place': (0, -.14, .56), 'hips': (6, 0, 0), 'chest': (4, 0, 0), 'neck': (22, 8, 0), 'head': (8, 8, 0), 'pawF_L': (0, 0, .82), 'pawF_R': (0, 0, .76), 'pawB_L': (0, 0, .36), 'pawB_R': (0, 0, .42)}),
                 (t(760), {'place': (0, -.06, .48), 'neck': (8, 0, 0), 'pawF_L': (0, 0, .60), 'pawF_R': (0, 0, .56), 'pawB_L': (0, 0, .36), 'pawB_R': (0, 0, .42)}),
                 (t(1100), {}), live=[[t(440), t(540)]], also=flat(t(1100)), next=t(640), out=t(760), hand='J', **more)


def snap(t, **more):
    """Its whole length coils to one side and whips straight, jaws first."""
    return keyed('bite',
                 (0, {}), (t(230), {'place': (0, -.03, -.20), 'hips': (0, -16, 0), 'spine': (0, 14, 0), 'chest': (-4, 22, 0), 'neck': (-6, 16, 0), 'head': (-10, 12, 0), 'jaw': (10, 0, 0), 'tail0': (0, 30, 0), 'tail1': (0, 24, 0)}),
                 (t(340), {'place': (0, -.03, -.24), 'hips': (0, -20, 0), 'spine': (0, 16, 0), 'chest': (-6, 26, 0), 'neck': (-8, 18, 0), 'head': (-14, 14, 0), 'jaw': (28, 0, 0), 'tail0': (0, 36, 0), 'tail1': (0, 28, 0)}),
                 (t(430), {'place': (0, .05, .36), 'hips': (0, 2, 0), 'chest': (-6, -4, 0), 'neck': (4, -6, 0), 'head': (-12, -4, 0), 'jaw': (40, 0, 0), 'tail0': (0, -10, 0), 'pawF_L': (0, .14, .40), 'pawF_R': (0, .10, .34)}),
                 (t(490), {'place': (0, -.02, .60), 'hips': (0, 6, 0), 'chest': (4, -8, 0), 'neck': (12, -8, 0), 'head': (4, -6, 8), 'jaw': (0, 0, 0), 'tail0': (0, -30, 0), 'tail1': (0, -20, 0), 'pawF_L': (0, 0, .62), 'pawF_R': (0, 0, .56)}),
                 (t(600), {'place': (0, -.04, .52), 'chest': (3, 4, 0), 'neck': (10, 16, 0), 'head': (4, 12, -8), 'tail0': (0, 14, 0), 'pawF_L': (0, 0, .62), 'pawF_R': (0, 0, .56)}),
                 (t(720), {'place': (0, -.03, .36), 'neck': (6, -10, 0), 'head': (2, -8, 6), 'pawF_L': (0, 0, .50), 'pawF_R': (0, 0, .50)}),
                 (t(1050), {}), live=[[t(410), t(520)]], next=t(620), out=t(760), hand='J', **more)


def winding(ms, turn):
    """A body that bends to put each foot further on: the hip goes with its foot, the shoulder with the other."""
    if not turn:
        return None
    side = lambda k: {'hips': (0, -turn * k, 0), 'chest': (0, turn * k * 1.7, 0), 'neck': (0, -turn * k * .5, 0), 'head': (0, -turn * k * .4, 0), 'tail0': (0, turn * k * 1.2, 0), 'tail1': (0, turn * k * 1.2, 0)}
    return [(0, side(1)), (ms * .25, side(0)), (ms * .5, side(-1)), (ms * .75, side(0)), (ms, side(1))]


def wild(hips, temper, lid, give=None, stance=1.0, look=1.0, wind=0):
    """hips: how high its own stand, m. temper: 'ram', 'deer', 'cat', 'newt' or 'bruiser'. lid: how far its left lid turns to shut (beast.py). wind: how
    far its body bends to each side as it goes, degrees."""
    size = hips / HOUND
    legs = lambda ms: round(ms * size ** 0.5)
    t = lambda ms: round(ms * max(0.65, size ** 0.5))
    give = {**({} if temper == 'cat' else HOOVED), **(give or {}), 'lid': lid}
    more = {'size': size, 'give': give, 'stance': stance}
    own = {'size': size, 'give': {'lid': lid}}      # what is thrown about bends as a dog does, and shuts its own eyes
    ms = 5600 if temper == 'cat' else 6400
    kinds = {
        'ram': lambda: [butt(t, **more), rear(t, 44, **more)],
        'deer': lambda: [hook(t, **more), rear(t, 6, **more)],
        'cat': lambda: [swat('swipeR', 'R', t, **more), swat('swipeL', 'L', t, **more), pounce(t, **own)],
        'newt': lambda: [snap(t, **more)],
        'bruiser': lambda: [butt(t, **more), snap(t, **more)],
    }
    return [
        Cut('idle', 'Dog_Idle', [(0, 540), (ms, 788)], loop=True, fps=15, also=alert(ms), give=give, stance=stance,
            lean=[(0, {}), (ms * .17, {'neck': (3 * look, 9 * look, 0), 'head': (2, 12 * look, 4)}), (ms * .33, {'neck': (4 * look, 10 * look, 0), 'head': (0, 14 * look, 6)}), (ms * .48, {'neck': (10 * look, 0, 0), 'head': (6, -2, 0)}), (ms * .64, {'neck': (8 * look, -8 * look, 0), 'head': (2, -12 * look, -5)}), (ms * .82, {'neck': (0, -4, 0), 'head': (-4, -4, 0)}), (ms, {})]),
        Cut('walk', 'Dog_Walk', [(0, 268), (legs(1050), 315)], loop=True, fps=30, give=give, stance=stance, lean=winding(legs(1050), wind)),
        Cut('trot', 'Dog_Trot', [(0, 206), (legs(640), 238)], loop=True, fps=30, give=give, stance=stance, lean=winding(legs(640), wind)),
        *([] if temper == 'newt' else [Cut('run', 'Dog_Gallop', [(0, 267), (legs(580), 292)], loop=True, fps=30, also=flat(legs(580)), give=give, stance=stance)]),
        *kinds[temper](),
        *calm(size, slow=max(0.8, size ** 0.35), neck=(78, 34) if temper == 'deer' else (52, 26), grass=temper in ('ram', 'deer'), **({'asleep': (12, -4), 'bed': .07} if temper == 'newt' else {}), give=give, stance=stance),
        *reactions(**own, slow=max(0.8, size ** 0.35)),
    ]
