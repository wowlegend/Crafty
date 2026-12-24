# sheet.sh a b ... -> s.jpg, two across
python3 - "$@" <<'P'
import sys
from PIL import Image
n=sys.argv[1:]; ims=[Image.open(f'${LAB:-/tmp/draw}/{k}.png').convert('RGB') for k in n]
s=Image.new('RGB',(2400,700*((len(n)+1)//2)))
for i,m in enumerate(ims): s.paste(m.resize((1200,700)),((i%2)*1200,i//2*700))
s.resize((2000,s.size[1]*5//6)).save('${LAB:-/tmp/draw}/s.jpg',quality=88)
P
