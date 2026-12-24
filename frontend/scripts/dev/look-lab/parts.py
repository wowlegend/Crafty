import re,json,collections,sys
for f in sys.argv[1:]:
    d=collections.defaultdict(list); b=None
    for l in open(f,errors='ignore'):
        l=l[29:].strip()
        if l.startswith('== '): b='old' if 'old' in l else 'new'
        elif l.startswith('PARTS') and b: j=json.loads(l[6:]); d[(j['place'],b)].append(j['frame'])
    for k in sorted(d): print(f[-6:],k,d[k],'median',round(sorted(d[k])[len(d[k])//2],1),'mean',round(sum(d[k])/len(d[k]),1))
