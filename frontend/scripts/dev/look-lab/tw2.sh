# tower.sh name COPY x,n,z,x,n,z HOUR   (own frame: eye, then what it looks at)
export PATH=/opt/node24/bin:$PATH; cd ${REPO:-.}; n=$1; shift
COPY=$1 AT=$2 HOUR=${3:-10} TIER=${TIER:-high} DRAW_SEARCH=grass=thick timeout ${T:-115} npm run -s draw -- /tmp/draw/tower.tsx --finish --out /tmp/draw/$n.mp4 --film ${FILM:-5} --fps ${FPS:-2} --size ${SIZE:-1200x700} > /tmp/draw/$n.log 2>&1; ffmpeg -v error -y -i /tmp/draw/$n.mp4 -update 1 /tmp/draw/$n.png; grep -iE "cannot|invalid|error|TOWER" /tmp/draw/$n.log | grep -v Audio | head -5 | cut -c1-400
