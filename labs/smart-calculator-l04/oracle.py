# Independent Python Fraction oracle; deterministic synthetic cases, no fiscal assumptions.
from fractions import Fraction
import json, random
rng=random.Random(20261206)
def round_ref(q,scale,mode):
    x=abs(q)*10**scale
    a,b=divmod(x.numerator,x.denominator)
    if mode!='TOWARD_ZERO' and (2*b>x.denominator or (2*b==x.denominator and (mode=='HALF_AWAY' or a%2))): a+=1
    return str(-a if q<0 else a)
out=[]
for i in range(300):
    n=rng.randint(-10**18,10**18);d=rng.randint(1,10**12)
    scale=rng.randint(0,8);mode=['HALF_AWAY','HALF_EVEN','TOWARD_ZERO'][i%3]
    out.append(dict(n=str(n),d=str(d),scale=scale,mode=mode,expected=round_ref(Fraction(n,d),scale,mode)))
for n in range(-20,21):
    for mode in ['HALF_AWAY','HALF_EVEN','TOWARD_ZERO']:
        out.append(dict(n=str(n*2+1),d='200',scale=2,mode=mode,expected=round_ref(Fraction(n*2+1,200),2,mode)))
print(json.dumps(out))
