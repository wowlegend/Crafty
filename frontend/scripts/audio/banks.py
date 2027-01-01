"""How the baked sounds are laid in files: what a first fight wants in one, all else in another that comes after it (src/store/firstBlow.ts).
`python3 scripts/audio/banks.py frontend` lays the two banks there are anew by these lists, without baking."""
import json, os, sys

BANKS = {
    # file: its manifest, and which of its voices can wait. What waits and is wanted sounds as it did before there were recordings (sfx), or is one layer less of a blow.
    'bank': ('sfxManifest', lambda n: n.split(':')[-1] in ('moss_brute', 'dragon', 'duskhound', 'skeleton', 'spider', 'cow', 'scale', 'glass', 'snow', 'sand') or n in (
        'thunder', 'roar', 'crabRoar', 'crabStep', 'shipCreak', 'freeze', 'freezeShatter', 'greatBell', 'toll', 'tideTurn', 'tideBell', 'siegeHorn', 'dragonBreath',
        'crustCrack', 'reel', 'fishCatch', 'splash', 'splashCast', 'hookShot', 'wingFlap', 'anvilHit', 'craft', 'crate', 'rune', 'zap', 'gear:crystal', 'wear:crystal', 'wear:iron', 'wear:leather')),
    'fight': ('fightManifest', lambda n: n.split(':')[-1] in ('ice', 'stone', 'bark', 'bone', 'wood') or n in (
        'after:metal', 'body:metal', 'sing:thin', 'sing:broad', 'break', 'warn', 'glint', 'slap') or n.startswith('effort:low')),
}


def lay(app, file, blob, voices):
    """Writes `voices` (each take's place in `blob` and its length) as `file`.bin and `file`Later.bin, and a manifest beside each."""
    name, waits = BANKS[file]
    for tail, mine in (('', lambda n: not waits(n)), ('Later', waits)):
        out, index = bytearray(), {}
        for voice, takes in voices.items():
            if not mine(voice): continue
            index[voice] = []
            for at, length in takes:
                index[voice].append([len(out), length]); out += blob[at:at + length]
        with open(os.path.join(app, f'src/audio/{file}{tail}.bin'), 'wb') as f: f.write(out)
        with open(os.path.join(app, f'src/audio/{name}{tail}.json'), 'w') as f:
            f.write('{\n  "bytes": %d,\n  "voices": {\n%s\n  }\n}\n' % (len(out), ',\n'.join(f'    {json.dumps(k)}: {json.dumps(v)}' for k, v in index.items())))
        print(f'{file}{tail}.bin: {len(out)} bytes, {len(index)} voices')


def lies(app, file):
    """A bank as it lies there: both its files as one, and where each take is in that."""
    name, blob, voices = BANKS[file][0], b'', {}
    for tail in ('', 'Later'):
        at = os.path.join(app, f'src/audio/{file}{tail}.bin')
        if not os.path.exists(at): continue
        base = len(blob)
        blob += open(at, 'rb').read()
        voices |= {k: [[base + a, n] for a, n in v] for k, v in json.load(open(os.path.join(app, f'src/audio/{name}{tail}.json')))['voices'].items()}
    return blob, voices


if __name__ == '__main__':
    for file in BANKS: lay(sys.argv[1], file, *lies(sys.argv[1], file))
