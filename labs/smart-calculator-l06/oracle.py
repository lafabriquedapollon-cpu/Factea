from fractions import Fraction as F
import random,json
r=random.Random(606)
def rnd(x):
 q,z=divmod(x.numerator,x.denominator);return q+int(z*2>=x.denominator)
rows=[]
for i in range(300):
 n=r.randrange(0,1000000);t=r.randrange(0,101);p=r.randrange(0,101);basis='HT' if i%2 else 'TTC'
 net=n if basis=='HT' else rnd(F(n*100,100+t));tax=rnd(F(net*t,100)) if basis=='HT' else n-net;rec=rnd(F(tax*p,100))
 rows.append(dict(amount=n,rate=t,recovery=p,basis=basis,expected=dict(net=str(net),vat=str(tax),gross=str(net+tax),recoverable=str(rec),nonRecoverable=str(tax-rec),economic=str(net+tax-rec))))

# Independent import and cash reference corpora. Rates deliberately synthetic.
imports=[]
for i in range(150):
 amount=r.randrange(1,100000);cf=r.randrange(1,3000);pf=r.randrange(1,3000);duty=r.randrange(0,101);tax=r.randrange(0,101);recovery=r.randrange(0,101);fee=r.randrange(0,10000)
 base=rnd(F(amount*cf,100));paid=rnd(F(amount*pf,100));d=rnd(F(base*duty,100));vb=base+d;vat=rnd(F(vb*tax,100));rec=rnd(F(vat*recovery,100));cash=paid+d+fee+vat
 imports.append(dict(amount=amount,cf=cf,pf=pf,duty=duty,tax=tax,recovery=recovery,fee=fee,expected=dict(customsValueMinor=str(base),supplierPaymentMinor=str(paid),vatBaseMinor=str(vb),vatMinor=str(vat),recoverableMinor=str(rec),economicMinor=str(cash-rec),cashOutMinor=str(cash))))
flows=[]
for i in range(150):
 opening=r.randrange(-10000,10000);draw=r.randrange(1,10000);purchase=r.randrange(0,20000);lock=r.randrange(0,10000);sale=r.randrange(0,40000);repay=r.randrange(0,draw+1);interest=r.randrange(0,1000)
 deltas=[draw,-purchase,-lock,sale,lock,-repay,-interest]
 balances=[opening]
 for delta in deltas:balances.append(balances[-1]+delta)
 flows.append(dict(opening=opening,draw=draw,purchase=purchase,lock=lock,sale=sale,repay=repay,interest=interest,expected=dict(closingMinor=str(balances[-1]),peakAdditionalCashMinor=str(max(0,-min(balances))),loanDrawMinor=str(draw),principalMinor=str(repay),financingChargesMinor=str(interest),outstandingLoan=str(draw-repay))))
print(json.dumps(dict(vat=rows,imports=imports,cash=flows)))

