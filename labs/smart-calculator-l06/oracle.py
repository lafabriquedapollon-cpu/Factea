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
print(json.dumps(rows))
