# cave.sh name SPOT TO EYE UP OFF OFFTO HOUR  (env WHICH, BODY, FILM)
SPOT=$2 TO=$3 EYE=${4:-1.7} UP=${5:-1.7} OFF=${6:-0} OFFTO=${7:-0} SCENE=${LAB:-/tmp/draw}/cave.tsx FILM=${FILM:-3} FPS=2 SIZE=${SIZE:-1200x700} bash ${LAB:-/tmp/draw}/world.sh $1 0 ${8:-10}; grep -E "CAVE" ${LAB:-/tmp/draw}/$1.log | head -2
