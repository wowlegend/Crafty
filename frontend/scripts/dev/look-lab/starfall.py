import numpy as np
from PIL import Image
W,H=1280,720
import sys
clock=float(sys.argv[1]); soft=1
h=3.78; f=np.array([np.sin(h),0.35,np.cos(h)]); f/=np.linalg.norm(f)
r=np.cross(f,[0,1,0]); r/=np.linalg.norm(r); u=np.cross(r,f)
t=np.tan(np.radians(32))
X,Y=np.meshgrid((np.arange(W)+.5)/W*2-1,1-(np.arange(H)+.5)/H*2)
d=f+X[...,None]*t*W/H*r+Y[...,None]*t*u; d/=np.linalg.norm(d,axis=-1,keepdims=True)
F=np.array([-.44,.72,-.64]); F/=np.linalg.norm(F); A=np.cross([0,1,0],F); A/=np.linalg.norm(A); U=np.cross(F,A)
away=np.arccos(np.clip(d@F,-1,1)); rnd=np.arctan2(d@A,d@U)/(2*np.pi)+.5; aside=np.sin(away)
fr=lambda v:v-np.floor(v)
ch=lambda a,b,k:fr(np.sin(a*127.1+b*311.7+k*74.7)*43758.5453)
ss=lambda a,b,x:(lambda k:k*k*(3-2*k))(np.clip((x-a)/(b-a),0,1))
L=np.zeros((H,W,3))
for i,(ways,wait,share,wide,bright,runs) in enumerate([(89,2.6,.55,.0016,.7,.55),(47,3.4,.5,.0021,1.5,.8),(23,6.1,.5,.003,2.6,1.2)]):
    at=rnd*ways+i*.37; way=np.floor(at); tt=clock/wait+ch(way,0,i+1); turn=np.floor(tt)%977; s=fr(tt)*wait/runs
    lx=ch(way,turn,i+11); ly=ch(way,turn,i+23); on=(ch(way,turn,i+37)<=share)&(s<(4 if i==2 else 1.3))
    frm=lx*1.3+.1; lg=(frm*.55+.16)*(ly*.8+.6); head=frm+lg*np.minimum(s,1); beh=head-away
    side=(fr(at)-.5+(ly-.5)*.7)*aside*2*np.pi/ways
    tail=ss(lg*.7,0,beh)*ss(-.0025*soft,.001,beh); w=(tail*.7+.3)*np.maximum(wide,.0013)
    burns=ss(0,.25,s)*ss(1.25,.85,s)*(s*.7+.5)
    seen=np.exp(-(side/w)**2)*tail**2*burns*bright*on
    L+=seen[...,None]*(np.array([.62,1.12,1.02]) if i==2 else np.array([.8,.95,1.2]))
    if i==2:
        L+=(np.exp(-(side**2+beh**2)/.00009)*burns*on*1.1)[...,None]*np.array([.3,1.2,.8])
        w2=.0014+.0011*s; tr=ss(frm,frm+lg*.3,away)*ss(frm+lg,frm+lg*.8,away)*(away<head)
        L+=(np.exp(-(side/w2)**2)*tr*np.exp(-np.maximum(s-.4,0)*1.1)*ss(4,3,s)*.45*on)[...,None]*np.array([.42,.75,1.05])
    print(i,len(np.unique(way[on])), seen.max())
Image.fromarray((np.clip(L,0,1)*255).astype('uint8')).save('/tmp/sf.png')
