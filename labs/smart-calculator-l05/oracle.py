from fractions import Fraction as F
import json,random
r=random.Random(20261207)
def enc(x):return None if x is None else {'n':str(x.numerator),'d':str(x.denominator)}
def split(n):
    ws={'finished':6,'coproduct':1,'waste':1}
    exact={k:F(n*w,8) for k,w in ws.items()}
    floor={k:x.numerator//x.denominator for k,x in exact.items()}
    for k in sorted(ws,key=lambda k:(-(exact[k]-floor[k]),k))[:n-sum(floor.values())]:floor[k]+=1
    return floor
out=[]
for i in range(240):
    raw,extra,fixed,qty,revenue,price=[r.randint(1,m) for m in (1000,300,400,100,3000,100)]
    a,b=split(raw*100),split(extra*100)
    postings={k:[{'sourceId':'extra','minor':str(b[k])},{'sourceId':'raw','minor':str(a[k])}] for k in a}
    cost=F(raw+extra+fixed);variable=F(raw+extra);q=F(qty);rev=F(revenue);lp=F(price);unit=cost/q;discounted=lp*F(9,10);target=unit/F(4,5);contribution=discounted-variable/q
    be=F(fixed)/contribution if contribution>0 else None
    whole=F((be.numerator+be.denominator-1)//be.denominator) if be is not None else None
    vals=dict(totalCost=cost,profit=rev-cost,margin=(rev-cost)/rev,markup=(rev-cost)/cost,unitCost=unit,targetUnitPrice=target,discountedUnitPrice=discounted,breakEvenQuantity=be,breakEvenWholeQuantity=whole,maxDiscountForTarget=(lp-target)/lp if lp>=target else None)
    out.append(dict(raw=raw,extra=extra,fixed=fixed,qty=qty,revenue=revenue,price=price,postings=postings,indicators={k:enc(x) for k,x in vals.items()}))
print(json.dumps(out))
