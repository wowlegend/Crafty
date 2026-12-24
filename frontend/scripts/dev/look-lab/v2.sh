# v2.sh name "x,y,z,lx,ly,lz" HOUR  (env OLD=1 the land as it was; OVER=1 heights over the ground)
SCENE=${LAB:-/tmp/draw}/vista2.tsx FILM=${FILM:-5} FPS=2 bash ${LAB:-/tmp/draw}/world.sh $1 $2 ${3:-10} | grep -v Audio; grep POSE ${LAB:-/tmp/draw}/$1.log | head -1
