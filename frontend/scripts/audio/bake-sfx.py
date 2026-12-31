#!/usr/bin/env python3
"""Bake Crafty's recorded sound bank: layers from the earshot catalogue, mixed offline into one mono MP3 per take.

Mixing here and not in the browser keeps a voice at one source node and one download, and lets every layer be shaped
(filter, pitch, start) without a line of game code. The recipes below are the bank: a voice is a name the game plays, with
an optional material after a colon (audio/voicePick.ts picks it), a level, a count of takes and its layers.

Source: npm @storytype/sounds-earshot 1.6.1 (MIT, Leon Lin's earshot; made from CC0 recordings). Read as data:
  mkdir -p /tmp/ear && curl -s "$(npm view @storytype/sounds-earshot@1.6.1 dist.tarball)" | tar xz -C /tmp/ear
  python3 -I scripts/audio/bake-sfx.py /tmp/ear/package/files .        (from frontend/; numpy, scipy, ffmpeg)
The voices under MADE come from a model instead, for what nobody has recorded: a dragon, a stone giant, a dead man's groan.

A level is the loudest 100 ms, K-weighted, in dB: the ear hears a short sound by its loudest moment, and an integrated
loudness would rank a click with a long quiet tail below its tail. The levels were set beside the synth voices they replace
(--levels prints any audio file's), so the mix keeps its balance; only footsteps came up, from a level nobody heard. The same recipes give the same bytes.
"""
import json, os, re, subprocess, sys, zlib
import numpy as np
from scipy.signal import butter, sosfilt, lfilter, resample_poly
from fractions import Fraction

SR = 44100
MADE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'made')

# (source, options): gain dB, at (s), rate, hp/lp (Hz), start/len (s, cut from the source), fade (s, tail)
V = {
    # Feet. One foot of each ground, never the pair some sources hold.
    'footstep:grass': (-31, 4, [('step-grass', dict(len=.22)), ('step-lawn', dict(gain=-7, len=.12, lp=900))]),
    'footstep:dirt': (-30, 4, [('step-lawn', dict(len=.14)), ('step-gravel', dict(gain=-12, len=.18))]),
    'footstep:stone': (-28, 4, [('step-stone', dict(len=.16)), ('land-concrete', dict(gain=-9, len=.1, hp=120))]),
    'footstep:sand': (-32, 4, [('step-gravel', dict(len=.2, lp=3800, rate=.85)), ('step-powder', dict(gain=-6, start=.3, len=.24))]),
    'footstep:snow': (-30, 4, [('step-snow', dict(len=.24)), ('step-powder', dict(gain=-5, start=.32, len=.26))]),
    'footstep:wood': (-28, 4, [('step-floorboard', dict(start=.04, len=.17)), ('hit-wood', dict(gain=-10, len=.1))]),
    'land:grass': (-23, 2, [('land-grass', dict(len=.2)), ('step-grass', dict(gain=-4, len=.24)), ('thump-soft', dict(gain=-5))]),
    'land:dirt': (-23, 2, [('land-dirt', dict(len=.2)), ('step-gravel', dict(gain=-8, len=.2)), ('thump-soft', dict(gain=-5))]),
    'land:stone': (-22, 2, [('land-concrete', dict(len=.2)), ('step-stone', dict(gain=-3, len=.18)), ('thump-soft', dict(gain=-6))]),
    'land:sand': (-24, 2, [('land-dirt', dict(len=.2, lp=1800)), ('step-powder', dict(gain=-2, start=.3, len=.35))]),
    'land:snow': (-24, 2, [('land-soft', dict(len=.2)), ('step-snow', dict(gain=-1, len=.26, rate=.85))]),
    'land:wood': (-22, 2, [('land-wood', dict(len=.25)), ('step-floorboard', dict(gain=-2, start=.04, len=.2, rate=.85))]),
    # What is worn moves with whoever wears it: under every step, softer than the step. Then the same as it is put on.
    'gear:iron': (-36, 4, [('chain-rattle', dict(start=.05, len=.17, lp=6500, fade=.09)), ('belt-buckle', dict(gain=-3, start=.1, len=.22, lp=6500, fade=.1)), ('hit-metal', dict(gain=-13, len=.14, hp=600, lp=4500, rate=1.35, fade=.1))]),
    'gear:crystal': (-36, 4, [('glass-clink', dict(len=.16, rate=.72, lp=6000, fade=.1)), ('belt-buckle', dict(gain=-4, start=.1, len=.2, lp=6000, fade=.1)), ('cloth-rustle', dict(gain=-9, start=.1, len=.2, fade=.1))]),
    'gear:leather': (-37, 4, [('leather-grab', dict(start=.05, len=.2, lp=5000, fade=.08)), ('cloth-rustle', dict(gain=-5, start=.08, len=.2, lp=5000, fade=.1))]),
    'wear:iron': (-21, 2, [('belt-buckle', dict(at=.12)), ('metal-drop', dict(gain=-7, len=.34, lp=5000, fade=.2)), ('leather-grab', dict(gain=-6, start=.05, len=.25)), ('lock-key', dict(gain=-9, at=.26, start=.36, len=.2))]),
    'wear:crystal': (-21, 2, [('glass-clink', dict(rate=.7, len=.5, fade=.25)), ('belt-buckle', dict(gain=-3, at=.13)), ('leather-grab', dict(gain=-6, start=.05, len=.25))]),
    'wear:leather': (-22, 2, [('leather-grab', dict(start=.05, len=.3)), ('swipe-cloth', dict(gain=-4, start=.08, len=.3)), ('belt-buckle', dict(gain=-9, at=.16, lp=6000))]),
    'jump': (-27, 2, [('swipe-cloth', dict(start=.06, len=.3)), ('land-soft', dict(gain=-6, rate=1.2, len=.1))]),
    # Blades. The whoosh carries the swing, the edge only glints on it.
    'swing': (-20, 4, [('sword-swing', dict(len=.3)), ('swing-blade', dict(gain=-3, len=.28)), ('shine-blade', dict(gain=-17, at=.03, start=.05))]),
    'swing:heavy': (-17, 2, [('swing-heavy', dict(rate=.85)), ('sword-swing', dict(gain=-3, at=.05, rate=.75)), ('sword-draw', dict(gain=-15, start=.2, len=.6))]),
    'heavyReady': (-21, 1, [('shine-blade', dict(rate=.8)), ('sword-draw', dict(gain=-5, start=.25, len=.7, rate=.9))]),
    # Hits: a body (punch), an edge (cut) and what the thing is made of.
    'hit:flesh': (-15, 4, [('punch-body', dict(start=.05, len=.25)), ('sword-cut', dict(gain=-5, start=.05, len=.3)), ('hit-slap', dict(gain=-10, len=.1, lp=5000))]),
    'hit:scale': (-14, 4, [('shield-block', dict(len=.3, rate=.85)), ('punch-body', dict(gain=-2, start=.05, len=.3, rate=.8)), ('clash-sword', dict(gain=-11, start=.04, len=.3))]),
    # Blocks.
    'blockBreak:stone': (-18, 3, [('break-rock', dict(len=.45, fade=.25, hp=70)), ('step-gravel', dict(gain=-3, at=.06, rate=.8)), ('step-pebbles', dict(gain=-8, at=.12, len=.3))]),
    'blockBreak:dirt': (-19, 3, [('step-gravel', dict(rate=.7, lp=3000)), ('land-dirt', dict(gain=-1, len=.2)), ('step-pebbles', dict(gain=-9, at=.08, len=.25))]),
    'blockBreak:wood': (-18, 3, [('break-crate', dict(len=.42)), ('hit-wood', dict(gain=-4)), ('twigs-snap', dict(gain=-12, at=.05, start=.01, len=.2))]),
    'blockBreak:glass': (-19, 2, [('break-glass', dict(len=.8, fade=.4))]),
    'blockBreak:sand': (-20, 3, [('step-powder', dict(start=.38, len=.36, rate=.8)), ('step-gravel', dict(gain=-4, lp=2800, rate=.75)), ('thump-soft', dict(gain=-9))]),
    'blockBreak:snow': (-20, 3, [('step-snow', dict(rate=.75)), ('step-powder', dict(gain=-3, start=.28, len=.4)), ('thump-soft', dict(gain=-9))]),
    'blockBreak:leaves': (-21, 3, [('step-leaves', dict(len=.45, fade=.2)), ('step-twigs', dict(gain=-8, start=.4, len=.14))]),
    'blockPlace:stone': (-20, 3, [('step-stone', dict(len=.18, rate=.75)), ('hit-wood', dict(gain=-8, lp=900)), ('thump-soft', dict(gain=-5))]),
    'blockPlace:dirt': (-21, 3, [('land-dirt', dict(len=.18)), ('step-grass', dict(gain=-7, len=.16)), ('thump-soft', dict(gain=-6))]),
    'blockPlace:wood': (-20, 3, [('knock-wood', dict(rate=.75)), ('hit-wood', dict(gain=-3, rate=.9))]),
    'blockPlace:glass': (-22, 2, [('glass-set', dict(len=.4)), ('thump-soft', dict(gain=-9))]),
    # Creatures and weather.
    'aggroGrowl': (-18, 3, [('bear-growl', dict(start=3.05, len=1.0, fade=.4)), ('snake-rattle', dict(gain=-19, len=.6, lp=5000))]),
    # Who it is, by ear alone: what it says when it sees you, when it is hurt and when it falls (once: nobody dies twice).
    'hurt:skeleton': (-20, 3, [('knock-wood', dict(rate=1.7)), ('twigs-snap', dict(gain=-4, start=.4, len=.2)), ('gasp-breath', dict(gain=-10, start=.15, len=.3, rate=.6))]),
    'death:skeleton': (-17, 1, [('twigs-snap', dict(start=.4, len=.7)), ('knock-wood', dict(gain=-3, at=.10, rate=1.5)), ('hit-wood', dict(gain=-5, at=.24, rate=1.6)), ('knock-wood', dict(gain=-7, at=.41, rate=1.9)),
                                ('hit-wood', dict(gain=-10, at=.60, rate=1.4)), ('knuckles-crack', dict(gain=-4, at=.2, start=1.05, len=.7))]),
    'hurt:pig': (-19, 3, [('pig-oink', dict(rate=1.12))]),
    'death:pig': (-20, 1, [('pig-oink', dict(rate=.82, fade=.2)), ('thump-soft', dict(gain=-3, at=.45))]),
    'hurt:cow': (-19, 2, [('cow-moo', dict(rate=1.12, start=.9, len=.7, fade=.3))]),
    'death:cow': (-20, 1, [('cow-moo', dict(rate=.85, start=.8, len=1.4, fade=.6)), ('thump-soft', dict(gain=0, at=1.2, rate=.8))]),
    'hurt:villager': (-22, 3, [('gasp-breath', dict(start=.13, len=.4))]),
    'magicExplosion': (-14, 2, [('explosion-near', dict(len=1.2, fade=.5)), ('fire-whoosh', dict(gain=-4, rate=1.2)), ('impact-deep', dict(gain=-6, len=.7, fade=.5))]),
    # Hands.
    'craft': (-19, 2, [('knock-wood', dict(rate=.9)), ('anvil-strike', dict(gain=-7, at=.13, rate=1.1, len=.7)), ('cloth-rustle', dict(gain=-13, start=.2, len=.4))]),
    'pickup': (-22, 3, [('leather-grab', dict(start=.06, len=.25)), ('tap-soft', dict(gain=-3))]),
    'uiOpen': (-25, 2, [('book-open', dict(start=.35, len=.4, fade=.15)), ('leather-grab', dict(gain=-7, start=.06, len=.2))]),
    'uiClose': (-25, 2, [('book-shut', dict()), ('paper-page', dict(gain=-9, start=.05, len=.25))]),
}

# Voices made by a model (Sony's Woosh) and not mixed from recordings: level and count of takes. The takes are in made/, as
# picked from eight or more by two scorers that never saw each other (made/made.json has each one's words and seed), cut to
# start on the sound. To redo one: scripts/audio/made/README.md.
MADE = {
    'roar': (-12, 2),
    'aggroGrowl:zombie': (-18, 2),
    'hurt:zombie': (-20, 3),
    'death:zombie': (-18, 1),
    'aggroGrowl:skeleton': (-19, 2),
    'aggroGrowl:spider': (-20, 2),
    'hurt:spider': (-21, 3),
    'death:spider': (-19, 1),
    'aggroGrowl:skitterling': (-22, 2),
    'hurt:skitterling': (-23, 3),
    'death:skitterling': (-21, 1),
    'aggroGrowl:duskhound': (-17, 2),
    'hurt:duskhound': (-20, 3),
    'death:duskhound': (-19, 1),
    'aggroGrowl:moss_brute': (-15, 2),
    'hurt:moss_brute': (-17, 3),
    'death:moss_brute': (-14, 1),
    'aggroGrowl:emberhusk': (-17, 2),
    'hurt:emberhusk': (-19, 3),
    'death:emberhusk': (-17, 1),
    'attack': (-19, 3),
    'hit:bone': (-15, 3),
    'hit:stone': (-14, 3),
    'parry': (-14, 2),
    'slam': (-13, 2),
    'thunder': (-14, 2),
    'ignite': (-20, 2),
    'freeze': (-19, 2),
    'magicCast': (-20, 2),
    'magicHit': (-18, 2),
    'zap': (-18, 2),
    'rune': (-19, 1),
    'siegeHorn': (-17, 1),
    'anvilHit': (-15, 2),
    'coin': (-22, 3),
    'crate': (-19, 1),
    'splash': (-17, 2),
    'splashCast': (-23, 1),
    'fishCatch': (-17, 1),
    'reel': (-24, 1),
    'hookShot': (-19, 1),
    'shipCreak': (-28, 2),
    'crabRoar': (-11, 2),
    'crabStep': (-14, 2),
    'freezeShatter': (-14, 1),
    'dragonBreath': (-13, 1),
    'wingFlap': (-17, 2),
    'greatBell': (-15, 1),
    'aggroGrowl:dragon': (-13, 2),
    'death:dragon': (-11, 1),
    'crustCrack': (-16, 1),
    'toll': (-15, 1),
    'tideBell': (-18, 1),
    'clang': (-16, 2),
    'tideTurn': (-19, 1),
}
V.update({v: (level, takes, [('made', dict(fade=.08))]) for v, (level, takes) in MADE.items()})

_cache = {}


def decode(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def source(root, name):
    if name not in _cache:
        _cache[name] = decode(os.path.join(root, name + '.mp3'))
    return _cache[name]


def k_level(x):
    """The loudest 100 ms, K-weighted (ITU-R BS.1770 at 48 kHz, close enough at 44.1), dB."""
    y = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, .73248077421585], x)
    y = lfilter([1, -2, 1], [1, -1.99004745483398, .99007225036621], y)
    n = SR // 10
    y = np.pad(y, (0, max(0, n - len(y))))
    c = np.cumsum(np.concatenate([[0], y * y]))
    return 10 * np.log10(np.max(c[n:] - c[:-n]) / n + 1e-12)


def layer(root, name, o, rng):
    x = source(root, name)
    a = int(o.get('start', 0) * SR)
    x = x[a:a + int(o['len'] * SR)] if 'len' in o else x[a:]
    # A variant is another take of the same foot or blade: a few percent of pitch, a decibel or two, a hair of time.
    r = Fraction(o.get('rate', 1) * (1 + rng.uniform(-.06, .06))).limit_denominator(60)
    x = resample_poly(x, r.denominator, r.numerator)
    for kind, key in (('highpass', 'hp'), ('lowpass', 'lp')):
        if key in o:
            x = sosfilt(butter(2, o[key] * (1 + rng.uniform(-.08, .08)), kind, fs=SR, output='sos'), x)
    x = x / (np.max(np.abs(x)) + 1e-9)
    n_in, n_out = int(.002 * SR), min(len(x) // 2, int(o.get('fade', .03) * SR))
    x[:n_in] *= np.linspace(0, 1, n_in)
    x[-n_out:] *= np.cos(np.linspace(0, np.pi / 2, n_out)) ** 2
    at = int(max(0, o.get('at', 0) + rng.uniform(0, .006)) * SR)
    return np.concatenate([np.zeros(at), x * 10 ** ((o.get('gain', 0) + rng.uniform(-1.5, 1.5)) / 20)])


def bake(root, voice, level, layers, take):
    rng = np.random.default_rng(zlib.crc32(f'{voice}#{take}'.encode()))
    parts = [layer(root, os.path.join(MADE_DIR, f"{voice.replace(':', '_')}-{take + 1}") if n == 'made' else n, o, rng) for n, o in layers]
    y = np.zeros(max(map(len, parts)))
    for p in parts:
        y[:len(p)] += p
    y = sosfilt(butter(2, 35, 'highpass', fs=SR, output='sos'), y)
    # Trim both ends at -50 dB: a late onset reads as lag, a silent tail is bytes.
    loud = np.nonzero(np.abs(y) > np.max(np.abs(y)) * 10 ** (-50 / 20))[0]
    y = y[loud[0]:loud[-1] + 1]
    n = min(len(y) // 3, int(.012 * SR))
    y[-n:] *= np.linspace(1, 0, n)
    y *= 10 ** ((level - k_level(y)) / 20)
    # Soft ceiling at -1 dBFS: only the hardest onsets reach it.
    top = 10 ** (-1 / 20)
    knee = .7 * top
    over = np.abs(y) > knee
    y[over] = np.sign(y[over]) * (knee + (top - knee) * np.tanh((np.abs(y[over]) - knee) / (top - knee)))
    return y


def main():
    if sys.argv[1] == '--levels':
        for p in sys.argv[2:]:
            x = decode(p)
            print(f'{os.path.basename(p):32s} {k_level(x):6.1f} dB  peak {np.max(np.abs(x)):.2f}  {len(x) / SR:.2f} s')
        return
    root, app = sys.argv[1:3]
    voices, used, blob = {}, set(), bytearray()
    for voice, (level, takes, layers) in V.items():
        used.update(n for n, _ in layers if n != 'made')
        voices[voice] = []
        for take in range(takes):
            throat = voice.split(':')[0] in ('aggroGrowl', 'hurt', 'death', 'roar', 'crabRoar', 'siegeHorn', 'dragonBreath', 'shipCreak', 'thunder', 'greatBell', 'tideBell', 'toll', 'tideTurn', 'rune')  # nothing in a throat, a storm or a bell is above 16 kHz
            mp3 = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', *(['-ar', '32000', '-b:a', '48k'] if throat else ['-b:a', '64k']),
                                  '-bitexact', '-map_metadata', '-1', '-id3v2_version', '0', '-f', 'mp3', '-'],
                                 input=bake(root, voice, level, layers, take).astype(np.float32).tobytes(), capture_output=True, check=True).stdout
            voices[voice].append([len(blob), len(mp3)])
            blob += mp3
    # One file, so the game asks once: the manifest says where each take's MP3 starts and how long it is.
    os.makedirs(os.path.join(app, 'public', 'sfx'), exist_ok=True)
    with open(os.path.join(app, 'src', 'audio', 'bank.bin'), 'wb') as f:
        f.write(blob)
    with open(os.path.join(app, 'src', 'audio', 'sfxManifest.json'), 'w') as f:
        f.write('{\n  "bytes": %d,\n  "voices": {\n' % len(blob))
        f.write(',\n'.join(f'    {json.dumps(k)}: {json.dumps(v)}' for k, v in voices.items()))
        f.write('\n  }\n}\n')
    credits(root, used, os.path.join(app, 'public', 'sfx', 'CREDITS.md'))
    print(f'{sum(map(len, voices.values()))} takes, {len(blob)} bytes, {len(voices)} voices from {len(used)} sources')


def credits(root, used, path):
    """The licence whole and, for the sources used, who recorded what they were made from."""
    ids = {n.replace('-', '/', 1) for n in used}
    lines = open(os.path.join(root, 'CREDITS-RECORDINGS.md'), encoding='utf-8').read().split('\n')
    kept = [re.sub(r': `.*$', '', ln) for ln in lines if ln.startswith('- ') and ids & set(re.findall(r'`([^`]+)`', ln))]
    mit = open(os.path.join(root, 'LICENSE-EARSHOT.md'), encoding='utf-8').read().split('## The earshot licence')[1].strip()
    with open(path, 'w', encoding='utf-8') as f:
        f.write('# Crafty\'s recorded sounds\n\n`src/audio/bank.bin` is mixed by `frontend/scripts/audio/bake-sfx.py` from the sounds of earshot 1.0.0 '
                'by Leon Lin\n(<https://github.com/Leonxlnx/earshot>, MIT, below), taken from the npm package `@storytype/sounds-earshot` 1.6.1.\n\n'
                'The monsters\' voices, the weather, the magic and the metal (the list is `scripts/audio/made/made.json`) were generated with\n'
                'Woosh by Sony AI (<https://github.com/SonyResearch/Woosh>), whose weights are for non-commercial use: Crafty is free.\n\n'
                'Some of those sounds were made from recordings in the public domain, which ask for no credit. It is given anyway:\n\n')
        f.write('\n'.join(kept) + '\n\n## The earshot licence\n\n' + mit + '\n')


if __name__ == '__main__':
    main()
