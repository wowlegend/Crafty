"""Raises the great range on the horizon (src/world/farRange.ts), wears it down and paints it, all the way round.

  python3 scripts/art/bake-range.py [drops, 1000000]          two minutes; needs numpy, numba and a Pillow that writes AVIF

A strip of land that closes on itself, 4.2 to 9.4 km off, is raised from ridged noise under SUMMITS, a million drops of rain cut it,
and it is looked at once from its middle: every column of the picture is a bearing, every row a height over the horizon.
`src/world/range/paint.avif`: the square root of its colour; alpha is how clear the air before it leaves it, and 0 is sky.
`src/world/range/light.avif`: the square root of how much sun a point takes, facing and shadows and all, at four hours of the sun's
half day (KEYS, which farRange.ts has too). `.small` ones are half the size, for touch screens. A new outline changes TOPS there: it is printed.
"""
import sys
import time
from pathlib import Path

import numba as nb
import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[2] / 'src' / 'world' / 'range'
W,D,BL=4096,560,560  # the strip: cells round, cells deep, and how many of them close it
PW,PH=8192,512; SS=2; E0,E1=-1.0,21.5; R0,CELL=4200.,9.2; EYE=70.
NOON=np.array([-55.,48.,-52.]); NOON/=np.linalg.norm(NOON)
KEYS=[.07,.35,.65,.93]

@nb.njit(cache=True)
def h2(i,j,s):
    h=(i*374761393+j*668265263+s*982451653)&0xffffffff; h=((h^(h>>13))*1274126177)&0xffffffff; return ((h^(h>>16))&0xffff)/65535.
@nb.njit(cache=True)
def vn(x,y,s):
    i=int(np.floor(x)); j=int(np.floor(y)); u=x-i; v=y-j; a=h2(i,j,s); b=h2(i+1,j,s); c=h2(i,j+1,s); d=h2(i+1,j+1,s)
    fu=u*u*u*(u*(u*6-15)+10); fv=v*v*v*(v*(v*6-15)+10); du=30*u*u*(u*(u-2)+1); dv=30*v*v*(v*(v-2)+1)
    k=a-b-c+d; return a+(b-a)*fu+(c-a)*fv+k*fu*fv, du*((b-a)+k*fv), dv*((c-a)+k*fu)
@nb.njit(parallel=True,cache=True)
def base(n,m,per,seed):
    H=np.zeros((m,n))
    for r in nb.prange(m):
        for c in range(n):
            x=c/per; y=r/per; wx,_,_=vn(x*.7+9,y*.7,seed+50); wy,_,_=vn(x*.7,y*.7+7,seed+51); x+=(wx-.5)*.9; y+=(wy-.5)*.9
            a=0.; amp=1.; dx=0.; dy=0.; tot=0.
            for o in range(9):
                v,gx,gy=vn(x,y,seed+o)
                if o<5: q=1-abs(2*v-1); sg=-1. if v>.5 else 1.; gx*=2*sg; gy*=2*sg; v=q*q
                dx+=gx*amp*.5; dy+=gy*amp*.5; a+=amp*v/(1+.5*(dx*dx+dy*dy)); tot+=amp; amp*=.5; X=x*1.6-y*1.2; y=x*1.2+y*1.6; x=X+3.1
            H[r,c]=a/tot
    return H
@nb.njit(cache=True)
def erode(H,drops,seed,rad=3,inertia=.05,cap=5.,ero=.32,dep=.28,evap=.015,grav=4.,steps=70):
    np.random.seed(seed); m,n=H.shape
    for _ in range(drops):
        x=np.random.random()*n; y=np.random.random()*(m-3)+1; dx=0.; dy=0.; sp=1.; w=1.; sed=0.
        for _ in range(steps):
            i=int(np.floor(x)); j=int(y); u=x-i; v=y-j; i%=n; I=(i+1)%n; a=H[j,i]; b=H[j,I]; c=H[j+1,i]; d=H[j+1,I]
            gx=(b-a)*(1-v)+(d-c)*v; gy=(c-a)*(1-u)+(d-b)*u; h=a*(1-u)*(1-v)+b*u*(1-v)+c*(1-u)*v+d*u*v
            dx=dx*inertia-gx*(1-inertia); dy=dy*inertia-gy*(1-inertia); l=np.hypot(dx,dy)
            if l<1e-9: break
            dx/=l; dy/=l; x+=dx; y+=dy
            if y<1 or y>=m-2: break
            i2=int(np.floor(x)); j2=int(y); u2=x-i2; v2=y-j2; i2%=n; I2=(i2+1)%n; hn=H[j2,i2]*(1-u2)*(1-v2)+H[j2,I2]*u2*(1-v2)+H[j2+1,i2]*(1-u2)*v2+H[j2+1,I2]*u2*v2; dh=hn-h
            C=max(-dh*sp*w*cap,.00002)
            if sed>C or dh>0:
                q=min(dh,sed) if dh>0 else (sed-C)*dep; sed-=q; H[j,i]+=q*(1-u)*(1-v); H[j,I]+=q*u*(1-v); H[j+1,i]+=q*(1-u)*v; H[j+1,I]+=q*u*v
            else:
                q=min((C-sed)*ero,-dh); s=0.; fx=u; 
                for jj in range(max(j-rad,0),min(j+rad+1,m)):
                    for k in range(-rad,rad+1): s+=max(0.,rad-np.hypot(k-fx,jj-y+dy))
                if s>0:
                    for jj in range(max(j-rad,0),min(j+rad+1,m)):
                        for k in range(-rad,rad+1): H[jj,(i+k)%n]-=q*max(0.,rad-np.hypot(k-fx,jj-y+dy))/s
                    sed+=q
            sp=np.sqrt(max(0.,sp*sp-dh*grav)); w*=1-evap
    return H

# it leaves a pass at 43 and at 223 degrees, where the sun sets and rises
# the great range, by degrees from north (-z) round by east (+x): where a summit stands, how far back (share of the depth), how high, how wide (cells), how steep
SUMMITS=[(27,.46,1.0,150,1.3),(33,.54,.60,90,1.3),(17.5,.54,.52,150,1.3),(57,.52,.52,130,1.25),(31,.24,.24,130,1.2),(65,.45,.42,170,1.2),(9,.55,.44,210,1.25),(-4,.42,.32,190,1.2),(-17,.52,.40,200,1.3),(76,.50,.34,190,1.2),(86,.45,.22,190,1.1),
 (204,.48,.84,230,1.45),(210,.38,.50,100,1.3),(196,.38,.44,150,1.3),(185,.55,.44,190,1.25),(237,.52,.50,120,1.3),(247,.5,.36,170,1.2),(168,.5,.28,200,1.2),(292,.5,.28,200,1.2),(262,.5,.2,200,1.1),(118,.5,.2,200,1.1),(318,.5,.18,200,1.1)]
def compose(H):
    y,x=np.mgrid[0:D,0:W].astype(float); Z=np.zeros((D,W)); E=np.zeros((D,W))
    for a,v,h,w,k in SUMMITS:
        dx=(x-(a%360)/360*W+W/2)%W-W/2; dy=(y-v*D)*1.15; d=np.hypot(dx,dy)/w
        # what ridges and gullies there are bend its foot in and out
        d=d*(1.25-.62*H); c=np.maximum(0,1-d/1.35); E=np.maximum(E,h*np.clip(1.6-d,0,1)); Z=np.maximum(Z,h*c**k)
    r=np.clip(np.minimum(y/(.16*D),1),0,1); foot=.055*np.clip(y/(.1*D),0,1)
    return (Z*.80+H*(E*.36+.075))*r+foot*H
@nb.njit(cache=True)
def hgt(Z,x,y):
    M,N=Z.shape; y=min(max(y,0.),M-1.001); j=int(y); i=int(np.floor(x)); u=x-i; w=y-j; i%=N; I=(i+1)%N
    u=u*u*(3-2*u)*.5+u*.5; w=w*w*(3-2*w)*.5+w*.5
    return (Z[j,i]*(1-u)+Z[j,I]*u)*(1-w)+(Z[j+1,i]*(1-u)+Z[j+1,I]*u)*w
@nb.njit(cache=True)
def rough(X,Y,Zz,o0,n):
    a=0.; amp=1.
    for o in range(o0,o0+n):
        f=.011*2.03**o; v,_,_=vn(X*f+o*17.3,Y*f+Zz*f*.6,300+o); q=1-abs(2*v-1); a+=amp*(q*q-.35); amp*=.52
    return a
@nb.njit(cache=True)
def full(Z,X,Y,n):
    r=np.sqrt(X*X+Y*Y); x=(np.arctan2(X,-Y)/(2*np.pi)%1.)*Z.shape[1]; h=hgt(Z,x,(r-R0)/CELL); return h+rough(X,Y,h,0,n)*(5+min(max(h,0)*.013,16))
@nb.njit(cache=True)
def far(Z,X,Y): return hgt(Z,(np.arctan2(X,-Y)/(2*np.pi)%1.)*Z.shape[1],(np.sqrt(X*X+Y*Y)-R0)/CELL)
@nb.njit(parallel=True,cache=True)
def look(Z,W,H):
    M,N=Z.shape; R=np.full((H,W),-1.,np.float32); st=.25
    for c in nb.prange(W):
        an=(c+.5)/W*2*np.pi; top=-1; sa=np.sin(an); ca=np.cos(an)
        for k in range(int((M-2)/st)):
            r=R0+k*st*CELL; h=full(Z,sa*r,-ca*r,6); e=np.degrees(np.arctan2(h-EYE,r)); row=min(int((e-E0)/(E1-E0)*H),H-1)
            while top<row: top+=1; R[top,c]=r
    return R
@nb.njit(parallel=True,cache=True)
def lies(Z,R):
    H,W=R.shape; O=np.zeros((H,W,6),np.float32)
    for c in nb.prange(W):
        an=(c+.5)/W*2*np.pi; sa=np.sin(an); ca=np.cos(an)
        for r_ in range(H):
            r=R[r_,c]
            if r<0: continue
            X=sa*r; Y=-ca*r; e=5.; h=full(Z,X,Y,7); gx=(full(Z,X+e,Y,7)-full(Z,X-e,Y,7))/(2*e); gy=(full(Z,X,Y+e,7)-full(Z,X,Y-e,7))/(2*e)
            E=26.; bx=(far(Z,X+E,Y)-far(Z,X-E,Y))/(2*E); by=(far(Z,X,Y+E)-far(Z,X,Y-E))/(2*E)
            cv=(far(Z,X+E,Y)+far(Z,X-E,Y)+far(Z,X,Y+E)+far(Z,X,Y-E)-4*far(Z,X,Y))/E
            O[r_,c]=(h,gx,gy,bx,by,cv)
    return O
@nb.njit(parallel=True,cache=True)
def lit(Z,R,Hh,S,DIR):
    """How much of the sun reaches a point at each of its places S (keys, tries, 3), and in the last channel how much sky does"""
    H,W=R.shape; K,T,_=S.shape; O=np.zeros((H,W,K+1),np.float32)
    for c in nb.prange(W):
        an=(c+.5)/W*2*np.pi; sa=np.sin(an); ca=np.cos(an)
        for r_ in range(H):
            r=R[r_,c]
            if r<0: continue
            X=sa*r; Y=-ca*r; h0=Hh[r_,c]+7.
            for k in range(K):
                got=0.
                for i in range(T):
                    sx,sy,sz=S[k,i]; free=1.; t=22.; hz=np.sqrt(sx*sx+sz*sz)
                    while t<4600:
                        z=h0+sy/hz*t
                        if z>2450: break
                        d=(z-far(Z,X+sx/hz*t,Y+sz/hz*t))/(t*.05+3)
                        if d<1: free=min(free,max(d,0.))
                        if free<=0: break
                        t*=1.14
                    got+=free
                O[r_,c,k]=got/T
            s=0.
            for d in range(DIR):
                a=(d+.37)/DIR*2*np.pi; m=0.; t=18.
                while t<1500:
                    q=(far(Z,X+np.cos(a)*t,Y+np.sin(a)*t)-h0)/t
                    if q>m: m=q
                    t*=1.5
                s+=1-m/np.sqrt(1+m*m)
            O[r_,c,K]=s/DIR
    return O
@nb.njit(parallel=True,cache=True)
def fbm(X,Y,f,n,s):
    O=np.zeros(X.shape,np.float32)
    for r in nb.prange(X.shape[0]):
        for c in range(X.shape[1]):
            a=0.; amp=1.; t=0.; q=f
            for o in range(n): v,_,_=vn(X[r,c]*q+o*9.1,Y[r,c]*q+o*3.7,s+o); a+=amp*v; t+=amp; amp*=.55; q*=2.07
            O[r,c]=a/t
    return O
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def arc(f):
    el=np.arcsin(NOON[1]); a=np.arctan2(NOON[0],NOON[2])+np.pi/2*np.cos(2*np.pi*f); s=np.sin(el)*np.sin(2*np.pi*f); c=np.sqrt(1-s*s); return np.array([np.sin(a)*c,s,np.cos(a)*c])
def save(name, a, quality):
    OUT.mkdir(exist_ok=True)
    for tag, im in (('', a), ('.small', a.reshape(PH//2,2,PW//2,2,4).mean((1,3)).round().astype(np.uint8))):
        Image.fromarray(im, 'RGBA').save(OUT/f'{name}{tag}.avif', quality=quality, subsampling='4:4:4', speed=5)


def land(drops, seed=11):
    R=base(W+BL,D,150.,seed); s=np.linspace(0,1,BL); s=s*s*(3-2*s)
    H=R[:,:W].copy(); H[:,:BL]=R[:,W:]*(1-s)+R[:,:BL]*s
    H=(H-H.min())/(H.max()-H.min()); Z=compose(H); Z/=Z.max(); Z=erode(Z.copy(),drops,seed)
    return np.clip(Z.astype(np.float32).astype(np.float64),0,None)*2450-60


if __name__=='__main__':
    Z=land(int(sys.argv[1]) if len(sys.argv)>1 else 1000000); print('worn down',flush=True)
    t0=time.time(); W,H=PW*SS,PH*SS; R=look(Z,W,H); G=lies(Z,R); print('lies',round(time.time()-t0,1),flush=True)
    r1=R[::SS,::SS]; S=np.array([[arc((k+d)*.5) for d in(-.045,-.015,.015,.045)] for k in KEYS]); S[...,1]=np.maximum(S[...,1],.03); Q=lit(Z,r1,G[::SS,::SS,0],S,10); print('lit',round(time.time()-t0,1),flush=True)
    an=(np.arange(W)+.5)/W*2*np.pi; hit=R>=0; X=(np.sin(an)*R).astype(np.float64); Y=(-np.cos(an)*R).astype(np.float64); h=G[...,0]
    n=np.stack([-G[...,1],np.ones_like(h),-G[...,2]],-1); n/=np.linalg.norm(n,axis=-1,keepdims=True); b=np.stack([-G[...,3],np.ones_like(h),-G[...,4]],-1); b/=np.linalg.norm(b,axis=-1,keepdims=True)
    up=n[...,1]; bup=b[...,1]; cv=G[...,5]; Qs=np.repeat(np.repeat(Q,SS,0),SS,1); ao=Qs[...,4]
    big=fbm(X,Y,1/900.,4,40); mid=fbm(X,Y+h*.5,1/90.,5,60); fine=fbm(X,Y+h*.7,1/14.,4,80); bed=fbm(X*.2+big*160,(h+X*.13+Y*.08+big*260)*1.,1/62.,4,90)
    lin=lambda q: np.array([(int(q[i:i+2],16)/255)**2.2 for i in(0,2,4)])
    mix=lambda a,b_,k: a*(1-k[...,None])+b_*k[...,None]
    rock=mix(mix(np.broadcast_to(lin('6f6a6b'),X.shape+(3,)),lin('a39a92'),ss(.36,.72,bed)*.75),lin('4b4c55'),ss(.46,.74,mid)*.6); rock=mix(rock,lin('8a7765'),ss(.5,.75,big)*.35); rock=rock*(.72+.56*fine)[...,None]
    scree=mix(np.broadcast_to(lin('9a9288'),X.shape+(3,)),lin('7d776f'),ss(.4,.7,fine)); sc=ss(.62,.76,bup)*ss(-.10,.06,cv)*ss(.35,.6,mid); c=mix(rock,scree,sc*.8)
    line=640+260*(big-.5)*2; green=ss(line+160,line-160,h+(mid-.5)*300)*ss(.52,.72,up*.5+bup*.5); fell=mix(np.broadcast_to(lin('66793f'),X.shape+(3,)),lin('868a52'),ss(.4,.7,mid)); fell=mix(fell,lin('4b6035'),ss(.5,.75,fine)*.6); c=mix(c,fell,green)
    wood=ss(430,250,h+(big-.5)*320+(mid-.5)*160)*ss(.50,.64,bup)*ss(.40,.52,mid*.5+big*.5+.06); tree=.35+1.1*ss(.35,.75,fbm(X,Y+h*.9,1/7.,2,120)); c=mix(c,lin('33502c')*tree[...,None],wood)
    low=980+300*(big-.5); snow=ss(low,low+420,h+(mid-.5)*420+cv*120)*ss(.40,.58,up*.6+bup*.4+(fine-.5)*.22); gully=ss(low-260,low+120,h)*ss(.02,.14,cv)*ss(.34,.5,bup)*.9; snow=np.maximum(snow,gully); c=mix(c,lin('f1f4fb'),snow)
    c=c*(.55+.45*np.clip(ao*1.25,0,1))[...,None]
    clear=np.where(hit,np.exp(-(R-2600)/9500*np.exp(-np.maximum(h,0)/2100)),0); a=np.where(hit,.35+.65*(clear-.35)/.65,0); print('clear',clear[hit].min(),clear[hit].max())
    def down(q): return q.reshape(PH,SS,PW,SS,-1).mean((1,3))
    w=hit.astype(np.float64)[...,None]; ws=down(w); cs=down(c*w)/np.maximum(ws,1e-6); ns=down(n*w); ns/=np.linalg.norm(ns,axis=-1,keepdims=True)+1e-9; al=down((a*w[...,0])[...,None])/np.maximum(ws,1e-6)
    cover=ws[...,0]; alpha=np.where(cover>.02,np.where(cover>.5,np.maximum(al[...,0],.35),.35*cover),0)
    # past the edge the colours run on into the sky, so that no dark rim is read there
    for ax in range(6):
        e=cover<=.02; 
        for s in((1,0),(-1,0),(0,1),(0,-1)):
            q=np.roll(cs,s,(0,1)); k=e&(np.roll(~e,s,(0,1))); cs[k]=q[k]; qn=np.roll(ns,s,(0,1)); ns[k]=qn[k]; cover=np.where(k,.021,cover); e=cover<=.02
    enc=lambda q: (np.clip(q,0,1)*255+.5).astype(np.uint8)
    P=np.concatenate([enc(np.sqrt(np.clip(cs,0,1))),enc(alpha)[...,None]],-1)[::-1]; save('paint',P,64)
    keys=np.array([arc(k*.5) for k in KEYS]); lm=np.clip(np.einsum('hwc,kc->hwk',n,keys),0,1)*Qs[...,:4]; ls=down(lm*w)/np.maximum(ws,1e-6); cover=ws[...,0]
    for ax in range(6):
        e=cover<=.02
        for q_ in((1,0),(-1,0),(0,1),(0,-1)):
            q=np.roll(ls,q_,(0,1)); k=e&(np.roll(~e,q_,(0,1))); ls[k]=q[k]; cover=np.where(k,.021,cover); e=cover<=.02
    L=enc(np.sqrt(np.clip(ls,0,1)))[::-1]; save('light',L,60)
    top=np.where((P[...,3]>4).any(0),PH-(P[...,3]>4).argmax(0),0)/PH; w=PW//128
    print('TOPS',[int(np.ceil(top[np.arange((i-1)*w,(i+1)*w+1)%PW].max()*100)+1) for i in range(128)])
