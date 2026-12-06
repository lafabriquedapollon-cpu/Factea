// SC-L04B — bounded exact rational arithmetic. BigInt never serialized as JSON.
import { decimal, fail, identifier } from './inputs.ts';
export type Rational = Readonly<{ n: bigint; d: bigint }>;
const LIMIT=10n**192n;
const abs=(v:bigint)=>v<0n?-v:v;
function bounded(v:bigint):bigint { if(abs(v)>=LIMIT) return fail('OVERFLOW');return v; }
function gcd(a:bigint,b:bigint):bigint { a=abs(a);b=abs(b);while(b!==0n){const r=a%b;a=b;b=r;}return a; }
export function rational(n:bigint,d=1n):Rational {
  if(typeof n!=='bigint'||typeof d!=='bigint')return fail('RATIONAL');
  bounded(n);bounded(d);if(d===0n)return fail('DIV_ZERO');
  if(d<0n){n=-n;d=-d;}const g=gcd(n,d);
  return Object.freeze({n:n/g,d:d/g});
}
export function fromDecimal(value:unknown):Rational {
  const v=decimal(value), neg=v.startsWith('-'), [a,b='']=v.replace('-','').split('.');
  return rational(BigInt(a+b)*(neg?-1n:1n),10n**BigInt(b.length));
}
export function add(a:Rational,b:Rational):Rational {return rational(a.n*b.d+b.n*a.d,a.d*b.d);}
export function sub(a:Rational,b:Rational):Rational {return rational(a.n*b.d-b.n*a.d,a.d*b.d);}
export function mul(a:Rational,b:Rational):Rational {return rational(a.n*b.n,a.d*b.d);}
export function div(a:Rational,b:Rational):Rational {return rational(a.n*b.d,a.d*b.n);}
export type Rounding='HALF_AWAY'|'HALF_EVEN'|'TOWARD_ZERO';
export function quantize(a:Rational,scale:number,mode:Rounding):bigint {
  if(!Number.isInteger(scale)||scale<0||scale>12)return fail('SCALE');
  if(!['HALF_AWAY','HALF_EVEN','TOWARD_ZERO'].includes(mode))return fail('ROUND_MODE');
  const scaled=bounded(abs(a.n)*10n**BigInt(scale)),q=scaled/a.d,r=scaled%a.d;
  const up=mode!=='TOWARD_ZERO'&&(r*2n>a.d||(r*2n===a.d&&(mode==='HALF_AWAY'||q%2n===1n)));
  return bounded((q+(up?1n:0n))*(a.n<0n?-1n:1n));
}
export function allocate(total:bigint,weights:readonly {id:string;weight:Rational}[]):ReadonlyArray<{id:string;minor:bigint}> {
  bounded(total);if(!weights.length||weights.length>500)return fail('WEIGHTS');
  const ids=new Set<string>();let sum=rational(0n);
  for(const w of weights){identifier(w.id);if(ids.has(w.id)||w.weight.n<=0n||w.weight.d<=0n)return fail('WEIGHTS');ids.add(w.id);sum=add(sum,w.weight);}
  const rows=weights.map(w=>{const share=div(mul(rational(abs(total)),w.weight),sum);return {id:w.id,minor:share.n/share.d,rem:rational(share.n%share.d,share.d)};});
  let left=abs(total)-rows.reduce((s,x)=>s+x.minor,0n);
  rows.sort((a,b)=>{const diff=a.rem.n*b.rem.d-b.rem.n*a.rem.d;return diff>0n?-1:diff<0n?1:a.id<b.id?-1:a.id>b.id?1:0;});
  if(left<0n||left>=BigInt(rows.length))return fail('ALLOCATION');
  for(const r of rows){if(left>0n){r.minor++;left--;}}
  return rows.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).map(r=>({id:r.id,minor:r.minor*(total<0n?-1n:1n)}));
}
