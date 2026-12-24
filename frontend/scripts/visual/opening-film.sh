#!/usr/bin/env bash
# The recorded opening (src/night/recorded), from the films of the shots `opening` and `opening-tall`: scripts/visual/opening-film.sh <dir with opening.mp4, opening-tall.mp4, opening.wav>
# The films: a commit on a claude/ branch that says [film opening,opening-tall --crf 12] (.github/workflows/film.yml), or here, a quarter of an hour each:
#   node scripts/visual/media.mjs --only opening,opening-tall --fps 30 --scale 1.25 --crf 12 --sound --out <dir>
set -euo pipefail
from=$1 to="$(cd "$(dirname "$0")/../../src/night/recorded" && pwd)"
squeeze() { # film, name, width
  local cut="scale=$3:-2:flags=lanczos,format=yuv420p" sound=(-i "$from/opening.wav" -map 0:v -map 1:a -shortest)
  ffmpeg -y -loglevel error -i "$from/$1.mp4" "${sound[@]}" -vf "$cut" -c:v libsvtav1 -preset 3 -crf 42 -g 300 -svtav1-params tune=0 -c:a libopus -b:a 64k -movflags +faststart "$to/opening-$2.av1.mp4"
  ffmpeg -y -loglevel error -i "$from/$1.mp4" "${sound[@]}" -vf "$cut" -c:v libx264 -preset slow -crf 26 -profile:v high -level 4.2 -g 300 -c:a aac -b:a 96k -movflags +faststart "$to/opening-$2.avc.mp4"
}
squeeze opening wide 1600
squeeze opening-tall tall 900
ls -l "$to"/*.mp4
