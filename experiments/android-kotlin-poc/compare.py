import json,sys
def words(ev):
    # word-level result: first time each expected word was locked, plus checker events
    pos={};chk=[]
    for e in ev['events']:
        if e['type']=='position' and e['state']=='locked' and e.get('expected'):
            w=e['expected']; k=(w['surah'],w['ayah'],w['word'])
            pos.setdefault(k,e['timeMs'])
        elif e['type'] not in('position','capabilities'):
            chk.append((e.get('state'),e.get('errorClass'),json.dumps(e.get('location')),e.get('timeMs')))
    return pos,chk
def cmp(a,b,la,lb):
    A=json.load(open(a));B=json.load(open(b))
    pa,ca=words(A);pb,cb=words(B)
    ws=sorted(set(pa)|set(pb))
    agree=sum(1 for w in ws if pa.get(w)==pb.get(w))
    same_ev=A['events']==B['events']
    print(f'{la} vs {lb}: events {len(A["events"])} vs {len(B["events"])}, byte-identical events={same_ev}; locked-word positions {agree}/{len(ws)} agree (same word, same ms); checker events {len(ca)} vs {len(cb)} equal={ca==cb}; mistakes equal={A["mistakes"]==B["mistakes"]}')
    return ws,pa,pb
if __name__=='__main__':
    cmp(*sys.argv[1:5])
