"""Synthetic fixture generator and independent direct business oracle.
No graph interpreter and no real Moroccan fiscal assumptions."""
import json, random
from fractions import Fraction as F
from pathlib import Path
rng=random.Random(20261206)
def val(f,u): return {'value':f'{F(f).numerator}/{F(f).denominator}','unit':u,'certainty':'CONFIRMED'}
def imp(x):
    q,loss,buy,fx,freight,transform,vat,rec,margin=map(F,[x[k] for k in ('qty','loss','buy','fx','freight','transform','vat','rec','margin')])
    base=buy*fx+freight+transform
    tax=base*vat
    cost=base+tax*(1-rec)
    sellable=q*(1-loss)
    return {k:val(v,u) for k,v,u in [('cost',cost,'MAD'),('cash',base+tax,'MAD'),('sellable',sellable,'kg'),('unitCost',cost/sellable,'MAD/kg'),('target',cost/(1-margin),'MAD'),('recoverable',tax*rec,'MAD')]}
def bid(x):
    q,price,labor,overhead,risk,margin,guarantee=map(F,[x[k] for k in ('qty','unit','labor','overhead','risk','margin','guarantee')])
    base=q*price+labor+overhead
    cost=base*(1+risk)
    return {'cost':val(cost,'MAD'),'target':val(cost/(1-margin),'MAD'),'cash':val(cost+guarantee,'MAD'),'unitCost':val(cost/q,'MAD/item')}
def split(x):
    cents=int(F(x['total'])*100)
    weights=[F(x[k]) for k in ('w0','w1','w2')]
    total=sum(weights)
    raw=[F(cents)*w/total for w in weights]
    floor=[v.numerator//v.denominator for v in raw]
    for i in sorted(range(3),key=lambda i:(-(raw[i]-floor[i]),i))[:cents-sum(floor)]: floor[i]+=1
    return {f's{i}':val(F(c,100),'MAD') for i,c in enumerate(floor)}|{'sum':val(F(sum(floor),100),'MAD')}
cases=[]
def append(fam,x):
    expected={'import':imp,'tender':bid,'allocation':split}[fam](x)
    cases.append({'id':f'{fam}-{len(cases):03d}','family':fam,'x':x,'expected':expected})
append('import',dict(qty='1000',loss='0.05',buy='5000',fx='10',freight='15000',transform='10000',vat='0',rec='1',margin='0.25'))
append('tender',dict(qty='1000',unit='450',labor='180000',overhead='320000',risk='0',margin='0.15',guarantee='30000'))
def rate(n):return f'{n//100}.{n%100:02d}'
for i in range(120):
    append('import',dict(qty=str(rng.randint(1,50000)),loss=rate(rng.randint(0,35)),buy=str(rng.randint(1,500000)),fx=rate(rng.randint(500,1500)),freight=str(rng.randint(0,100000)),transform=str(rng.randint(0,100000)),vat=rate(rng.randint(0,25)),rec=rate(rng.randint(0,100)),margin=rate(rng.randint(0,75))))
for i in range(120):
    append('tender',dict(qty=str(rng.randint(1,50000)),unit=rate(rng.randint(1,900000)),labor=str(rng.randint(0,100000)),overhead=str(rng.randint(0,100000)),risk=rate(rng.randint(0,25)),margin=rate(rng.randint(0,75)),guarantee=str(rng.randint(0,100000))))
for i in range(40):
    weights=[rng.randint(0,100) for _ in range(3)]
    if not sum(weights):weights[0]=1
    if i==0:weights=[1,1,1];cents=1
    else:cents=rng.randint(0,100000)
    append('allocation',dict(total=rate(cents),**{f'w{k}':str(w) for k,w in enumerate(weights)}))
assert len(cases)==282
assert cases[0]['expected']['cost']['value']=='75000/1'
assert cases[0]['expected']['sellable']['value']=='950/1'
assert cases[0]['expected']['target']['value']=='100000/1'
assert cases[1]['expected']['cost']['value']=='950000/1'
assert cases[1]['expected']['target']['value']=='19000000/17'
assert cases[242]['expected']['s0']['value']=='1/100'
Path('fixtures.generated.json').write_text(json.dumps(cases,sort_keys=True,separators=(',',':'))+'\n')
print('SC_L03_ORACLE',len(cases))
