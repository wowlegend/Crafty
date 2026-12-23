#!/bin/sh
# Rebuild the Shadow Dragon (build-dragon.py, on build-character.py's kit) and every hub building from
# build-building.py and every landmark from build-landmark.py, and compare each byte for byte with the one
# committed beside it. CI never runs Blender, so this is the check that the committed models are what the script
# builds: run it before a commit that touches the script or a model. Needs a Python with Blender's `bpy` module
# (pip install bpy, Blender 5.3), named by BPY_PYTHON (default: python3). Exit 1 names every model that differs.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
models="$here/../../src/render/models"
py=${BPY_PYTHON:-python3}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
bad=0
# The Shadow Dragon is built by its own script, on the same builder.
"$py" -I "$here/build-dragon.py" "$tmp/boss-dragon.glb" >/dev/null 2>&1 || { echo "FAILED to build the dragon"; bad=1; }
if [ -f "$tmp/boss-dragon.glb" ] && cmp -s "$tmp/boss-dragon.glb" "$models/boss-dragon.glb"; then echo "ok boss-dragon"; else echo "DIFFERS boss-dragon"; bad=1; fi
for kind in lodge forge stall watchtower cabin house farmhouse hearth plaza terrace props chest; do
  name="building-$kind"
  "$py" -I "$here/build-building.py" "$kind" "$tmp/$name.glb" >/dev/null 2>&1 || { echo "FAILED to build $kind"; bad=1; continue; }
  if cmp -s "$tmp/$name.glb" "$models/$name.glb"; then echo "ok $name"; else echo "DIFFERS $name"; bad=1; fi
done
for kind in shrine spire circle eldertree beacon bridge guardian temple gate head waypost lair; do
  name="landmark-$kind"
  "$py" -I "$here/build-landmark.py" "$kind" "$tmp/$name.glb" >/dev/null 2>&1 || { echo "FAILED to build $kind"; bad=1; continue; }
  if cmp -s "$tmp/$name.glb" "$models/$name.glb"; then echo "ok $name"; else echo "DIFFERS $name"; bad=1; fi
done
exit $bad
