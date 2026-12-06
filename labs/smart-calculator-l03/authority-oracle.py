"""Independent direct-equation synthetic authority oracle. No candidate graph or ledger interpreter."""
from fractions import Fraction as F
import json, random
from pathlib import Path
rng=random.Random(20261207)
def rnd(x):
    assert x>=0
    return (2*x.numerator+x.denominator)//(2*x.denominator)
def split(n,ws):
    a=[F(n*w,sum(ws)) for w in ws];out=[x.numerator//x.denominator for x in a]
    for i in sorted(range(len(ws)),key=lambda k:(-(a[k]-out[k]),k))[:n-sum(out)]:out[i]+=1
    return out
def blank():return dict(economic=0,recoverable=0,cashOnly=0,cash=0)
def inc(d,n,r):
    d['cash']+=n;d[{'ECONOMIC':'economic','RECOVERABLE':'recoverable','CASH_ONLY':'cashOnly'}[r]]+=n
def ss(d):return {k:str(v) for k,v in d.items()}
def rate(n):return f'{n//100}.{n%100:02d}'
families=['import','tender','retail','service']
cases=[]
for fam in families:
  for pair in range(30):
    vals=[rng.randint(1,5000000),rng.randint(0,500000),rng.randint(0,500000),rng.randint(0,300000)]
    ws=[rng.randint(1,100),rng.randint(0,100),rng.randint(0,100)]
    if fam=='retail' and pair==0:vals=[1,0,0,0];ws=[1,1,1]
    fx=rate(rng.randint(700,1400))
    risk=rate(rng.randint(0,25));rec=rate(rng.randint(0,20))
    if fam=='retail' and pair==0:risk='0';rec='0'
    for alt in (0,1):
      x=vals.copy();x[0]+=alt*137
      evidence=[];charges=[];amount={};roles={};base=[]
      names={'import':['goods','freight','transform','guarantee'],'tender':['materials','subcontract','overhead','guarantee'],'retail':['inventory','delivery','advertising','deposit'],'service':['labor','tools','travel','deposit']}[fam]
      for i,k in enumerate(names):
        e={'id':'e'+k,'source':'src'+k,'currency':'USD' if fam=='import' and i==0 else 'MAD','minor':str(x[i]),'certainty':'CONFIRMED','fx':fx if fam=='import' and i==0 else None}
        evidence.append(e);r='CASH_ONLY' if i==3 else 'ECONOMIC';charges.append({'id':k,'kind':'EVIDENCE','evidenceId':e['id'],'role':r});roles[k]=r;amount[k]=rnd(F(x[i])*F(fx)) if e['currency']=='USD' else x[i]
        if i<3:base.append(k)
      for k,rr,r in [('extra',risk,'ECONOMIC'),('recover',rec,'RECOVERABLE')]:
        charges.append({'id':k,'kind':'RATE','basis':base.copy(),'rate':rr,'rule':'rule'+k,'role':r});roles[k]=r;amount[k]=rnd(F(sum(amount[b] for b in base))*F(rr))
      econ=base+['extra'];cash=[names[3],'recover'];buckets=['a','b','c','cash']
      # Deliberately different configured templates; same engine and authority contract.
      if fam in ('import','tender'):
        ops=[{'kind':'MERGE','tokens':['t_'+k for k in econ],'out':'pool','bucket':'work'},{'kind':'SPLIT','token':'pool','outputs':[{'id':'part'+b,'bucket':b,'weight':str(w)} for b,w in zip(buckets[:3],ws)]}]
      else:
        ops=[]
        for k in econ:ops.append({'kind':'SPLIT','token':'t_'+k,'outputs':[{'id':k+b,'bucket':b,'weight':str(w)} for b,w in zip(buckets[:3],ws)]})
        for b in buckets[:3]:ops.append({'kind':'MERGE','tokens':[k+b for k in econ],'out':'part'+b,'bucket':b})
      ops += [{'kind':'MERGE','tokens':['t_'+k for k in cash],'out':'cashout','bucket':'cash'}]
      result={b:blank() for b in buckets};tot=blank()
      for k in econ:
        for b,n in zip(buckets[:3],split(amount[k],ws)):inc(result[b],n,roles[k])
        inc(tot,amount[k],roles[k])
      for k in cash:inc(result['cash'],amount[k],roles[k]);inc(tot,amount[k],roles[k])
      cases.append({'id':f'{fam}-{pair}-{alt}','family':fam,'pair':pair,'alt':alt,'p':{'evidence':evidence,'charges':charges,'ops':ops,'buckets':buckets},'expected':{'charges':{k:str(v) for k,v in amount.items()},'totals':ss(tot),'buckets':{k:ss(v) for k,v in result.items()}}})
assert len(cases)==240
fixed=next(c for c in cases if c['id']=='retail-0-0')
assert fixed['expected']['totals']['economic']=='1' and fixed['expected']['buckets']['a']['economic']=='1'
numeric=[]
for i in range(100):
    a=rate(rng.randint(0,10**9));b=rate(rng.randint(1,10**6));c=rate(rng.randint(1,10**6))
    exact=F(a)/F(b)*F(c)
    numeric.append({'id':str(i),'a':a,'b':b,'c':c,'cents':str(rnd(exact*100))})
# Positive value just below half cent. Denominator 10^96 is reachable with bounded decimal literals.
assert rnd((F('1.005')-F(1,10**96))*100)==100
Path('authority.generated.json').write_text(json.dumps(cases,sort_keys=True,separators=(',',':'))+'\n')
Path('numeric.generated.json').write_text(json.dumps(numeric,sort_keys=True,separators=(',',':'))+'\n')
print('SC_AUTH_ORACLE',len(cases),'SC_NUMERIC_ORACLE',len(numeric))
