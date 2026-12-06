// Architecture lab only: authoritative cost identity/partition kernel, not production ledger.
import {engines} from './engine.mjs';
const need=(ok,code)=>{if(!ok)throw Error(code)};
const id=x=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x);
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x)&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
const exact=(x,keys)=>need(plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)),'AUTH_SCHEMA');
const cents=x=>{need(typeof x==='string'&&/^(0|[1-9]\d{0,23})$/.test(x),'AUTH_AMOUNT');return BigInt(x)};
const decCents=n=>String(n/100n)+'.'+String(n%100n).padStart(2,'0');
const role=x=>['ECONOMIC','RECOVERABLE','CASH_ONLY'].includes(x);
const inpt=(id,value,unit,source)=>({id,value,unit,certainty:'CONFIRMED',...(source?{source}:{})});
const node=(id,op,args,slot)=>({id,op,args,stage:'custom',...(slot===undefined?{}:{slot})});
function outCents(r){need(r?.unit==='MAD'&&r.certainty==='CONFIRMED'&&typeof r.value==='string'&&/^\d+\/[1-9]\d*$/.test(r.value),'AUTH_RESULT');const [a,b]=r.value.split('/').map(BigInt);need(a*100n%b===0n,'AUTH_ROUND');const n=a*100n/b;need(n.toString().length<=24,'AUTH_LIMIT');return n}
const sumMap=m=>[...m.values()].reduce((a,b)=>a+b,0n);
function viaEvidence(fn,e){
 const inputs=[inpt('raw',decCents(cents(e.minor)),e.currency,'source')],nodes=[];
 if(e.currency==='USD'){inputs.push(inpt('fx',e.fx,'MAD/USD'));nodes.push(node('converted','MUL',['raw','fx']),node('amount','ROUND2',['converted']))}else nodes.push(node('amount','ROUND2',['raw']));
 return outCents(fn({inputs,nodes,outputs:['amount']}).amount);
}
function viaRate(fn,base,rate){
 const inputs=base.map((x,i)=>inpt('b'+i,decCents(x),'MAD','basis'+i));inputs.push(inpt('rate',rate,'1'));
 return outCents(fn({inputs,nodes:[node('base','SUM_COST',base.map((_,i)=>'b'+i)),node('scaled','MUL',['base','rate']),node('amount','ROUND2',['scaled'])],outputs:['amount']}).amount);
}
function partition(fn,n,weights){
 const inputs=[inpt('total',decCents(n),'MAD'),...weights.map((w,i)=>inpt('w'+i,w,'1'))],args=inputs.map(x=>x.id),nodes=weights.map((_,i)=>node('s'+i,'ALLOC',args,i)),outputs=nodes.map(x=>x.id),r=fn({inputs,nodes,outputs}),parts=outputs.map(k=>outCents(r[k]));
 need(parts.reduce((a,b)=>a+b,0n)===n,'AUTH_CONSERVATION');return parts
}
const empty=()=>({economic:0n,recoverable:0n,cashOnly:0n,cash:0n});
function accumulate(t,n,r){t.cash+=n;if(r==='ECONOMIC')t.economic+=n;else if(r==='RECOVERABLE')t.recoverable+=n;else t.cashOnly+=n}
const serialize=x=>Object.fromEntries(Object.entries(x).map(([k,v])=>[k,v.toString()]));
export function authoritative(key,p,confirmed,claim){
 need(confirmed===true,'AUTH_CONFIRM');need(Object.hasOwn(engines,key),'AUTH_ENGINE');const fn=engines[key];
 exact(p,['evidence','charges','ops','buckets']);need(Array.isArray(p.evidence)&&p.evidence.length>0&&p.evidence.length<=24&&Array.isArray(p.charges)&&p.charges.length<=32&&Array.isArray(p.ops)&&p.ops.length<=100&&Array.isArray(p.buckets)&&p.buckets.length>0&&p.buckets.length<=16&&p.buckets.every(id)&&new Set(p.buckets).size===p.buckets.length,'AUTH_LIMIT');
 const evidence=new Map(),sources=new Set();
 for(const e of p.evidence){exact(e,['id','source','currency','minor','certainty','fx']);need(id(e.id)&&id(e.source)&&!evidence.has(e.id)&&!sources.has(e.source),'AUTH_SOURCE_DUP');need(e.certainty==='CONFIRMED'&&e.minor!==null,'AUTH_UNKNOWN');cents(e.minor);need(['MAD','USD'].includes(e.currency),'AUTH_CURRENCY');need(e.currency==='MAD'?e.fx===null:typeof e.fx==='string'&&/^(?:0|[1-9]\d{0,5})(?:\.\d{1,6})?$/.test(e.fx)&&/[1-9]/.test(e.fx),'AUTH_FX');evidence.set(e.id,e);sources.add(e.source)}
 const charges=new Map(),used=new Set(),rules=new Set(),external=new Set(),tokens=new Map(),allTokens=new Set();
 function mint(k,parts,bucket){need(id(k)&&!allTokens.has(k)&&id(bucket),'AUTH_TOKEN_ID');allTokens.add(k);tokens.set(k,{parts,bucket})}
 function consume(k){need(id(k)&&tokens.has(k),'AUTH_TOKEN_SPENT');const t=tokens.get(k);tokens.delete(k);return t}
 for(const c of p.charges){
  need(plain(c)&&id(c.id)&&!charges.has(c.id)&&role(c.role),'AUTH_CHARGE');
  let amount;
  if(c.kind==='EVIDENCE'){exact(c,['id','kind','evidenceId','role']);need(evidence.has(c.evidenceId)&&!used.has(c.evidenceId),'AUTH_EVIDENCE_DUP');used.add(c.evidenceId);amount=viaEvidence(fn,evidence.get(c.evidenceId));external.add(c.id)}
  else if(c.kind==='RATE'){exact(c,['id','kind','basis','rate','rule','role']);need(id(c.rule)&&Array.isArray(c.basis)&&c.basis.length>0&&c.basis.length<=24&&new Set(c.basis).size===c.basis.length&&c.basis.every(x=>external.has(x)),'AUTH_BASIS');need(typeof c.rate==='string'&&/^(?:0(?:\.\d{1,6})?|1(?:\.0{1,6})?)$/.test(c.rate),'AUTH_RATE');const ruleKey=JSON.stringify([c.rule,[...c.basis].sort()]);need(!rules.has(ruleKey),'AUTH_RULE_DUP');rules.add(ruleKey);amount=viaRate(fn,c.basis.map(x=>charges.get(x).amount),c.rate)}
  else throw Error('AUTH_KIND');
  charges.set(c.id,{amount,role:c.role});mint('t_'+c.id,new Map([[c.id,amount]]),'unassigned');
 }
 need(used.size===evidence.size,'AUTH_UNUSED_EVIDENCE');
 for(const o of p.ops){
  if(o.kind==='TRANSFER'){exact(o,['kind','token','out','bucket']);const t=consume(o.token);mint(o.out,t.parts,o.bucket)}
  else if(o.kind==='MERGE'){exact(o,['kind','tokens','out','bucket']);need(Array.isArray(o.tokens)&&o.tokens.length>=2&&o.tokens.length<=32&&new Set(o.tokens).size===o.tokens.length,'AUTH_MERGE');const parts=new Map();for(const k of o.tokens)for(const [charge,n] of consume(k).parts)parts.set(charge,(parts.get(charge)??0n)+n);mint(o.out,parts,o.bucket)}
  else if(o.kind==='SPLIT'){exact(o,['kind','token','outputs']);need(Array.isArray(o.outputs)&&o.outputs.length>=2&&o.outputs.length<=8,'AUTH_SPLIT');for(const x of o.outputs){exact(x,['id','bucket','weight']);need(id(x.id)&&id(x.bucket)&&typeof x.weight==='string'&&/^(0|[1-9]\d{0,5})$/.test(x.weight),'AUTH_WEIGHT')}need(o.outputs.some(x=>x.weight!=='0'),'AUTH_WEIGHT');const t=consume(o.token),parts=o.outputs.map(()=>new Map());for(const [charge,n] of t.parts){const split=partition(fn,n,o.outputs.map(x=>x.weight));split.forEach((v,i)=>parts[i].set(charge,v))}o.outputs.forEach((x,i)=>mint(x.id,parts[i],x.bucket))}
  else throw Error('AUTH_OP');
 }
 const totals=empty(),buckets=new Map(p.buckets.map(b=>[b,empty()])),seen=new Map();
 for(const t of tokens.values()){need(buckets.has(t.bucket),'AUTH_UNALLOCATED');for(const [charge,n] of t.parts){need(charges.has(charge)&&n>=0n,'AUTH_TOKEN');seen.set(charge,(seen.get(charge)??0n)+n);const r=charges.get(charge).role;accumulate(totals,n,r);accumulate(buckets.get(t.bucket),n,r)}}
 for(const [k,v] of charges)need(seen.get(k)===v.amount,'AUTH_CONSERVATION');
 need(totals.cash===totals.economic+totals.recoverable+totals.cashOnly,'AUTH_CONSERVATION');
 if(claim!==undefined){exact(claim,['economic','cash']);need(cents(claim.economic)===totals.economic&&cents(claim.cash)===totals.cash,'AUTH_CLAIM_MISMATCH')}
 return {charges:Object.fromEntries([...charges].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,v.amount.toString()])),totals:serialize(totals),buckets:Object.fromEntries([...buckets].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,serialize(v)]))};
}
