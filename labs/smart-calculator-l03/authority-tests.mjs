import {authoritative} from './authority.mjs';
import {engines} from './engine.mjs';
const need=(x,m)=>{if(!x)throw Error(m)};
function canonical(x){if(Array.isArray(x))return x.map(canonical);if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));return x}
const eq=(a,b,m)=>need(JSON.stringify(canonical(a))===JSON.stringify(canonical(b)),m);
function reject(fn,code){try{fn()}catch(e){need(e.message===code,'expected '+code+' got '+e.message);return}throw Error('expected '+code)}
export function runAuthority(fixtures){
 const results={A:{valid:0,rejected:0},B:{valid:0,rejected:0},C:{valid:0,rejected:0}},seed=fixtures[0].p,neg=[];
 const bad=(code,mutate,confirmed=true,claim)=>{const p=structuredClone(seed);mutate(p);neg.push({p,code,confirmed,claim})};
 bad('AUTH_CONFIRM',()=>{},false);
 bad('AUTH_SOURCE_DUP',p=>{p.evidence[1].source=p.evidence[0].source});
 bad('AUTH_UNKNOWN',p=>{p.evidence[0].minor=null;p.evidence[0].certainty='UNKNOWN'});
 bad('AUTH_AMOUNT',p=>{p.evidence[0].minor='-1'});
 bad('AUTH_FX',p=>{p.evidence[0].fx=null});
 bad('AUTH_CURRENCY',p=>{p.evidence[0].currency='EUR'});
 bad('AUTH_EVIDENCE_DUP',p=>{p.charges[1].evidenceId=p.charges[0].evidenceId});
 bad('AUTH_BASIS',p=>{const c=p.charges.find(x=>x.kind==='RATE');c.basis.push(c.basis[0])});
 bad('AUTH_RATE',p=>{p.charges.find(x=>x.kind==='RATE').rate='1.01'});
 bad('AUTH_RULE_DUP',p=>{const c=structuredClone(p.charges.find(x=>x.kind==='RATE'));c.id='copyRate';p.charges.push(c)});
 bad('AUTH_MERGE',p=>{p.ops[0].tokens.push(p.ops[0].tokens[0])});
 bad('AUTH_TOKEN_SPENT',p=>{p.ops.push({kind:'TRANSFER',token:p.ops[0].tokens[0],out:'reused',bucket:'a'})});
 bad('AUTH_TOKEN_ID',p=>{p.ops[1].outputs[1].id=p.ops[1].outputs[0].id});
 bad('AUTH_WEIGHT',p=>{for(const x of p.ops[1].outputs)x.weight='0'});
 bad('AUTH_UNALLOCATED',p=>{p.ops.pop()});
 bad('AUTH_CLAIM_MISMATCH',()=>{},true,{economic:'0',cash:'0'});
 bad('AUTH_SCHEMA',p=>{p.code='eval'});
 bad('AUTH_OP',p=>{p.ops.push({kind:'EVAL'})});
 const pairs=new Map();for(const f of fixtures){const k=f.family+':'+f.pair;const a=pairs.get(k)??[];a.push(f);pairs.set(k,a)}
 need(fixtures.length===240&&pairs.size===120&&[...pairs.values()].every(a=>a.length===2&&a[0].alt===0&&a[1].alt===1&&a[0].expected.totals.economic!==a[1].expected.totals.economic),'scenario pair coverage');
 for(const f of fixtures){
  const before=JSON.stringify(f.p);let reference;
  for(const key of Object.keys(engines)){
   const r=authoritative(key,f.p,true,{economic:f.expected.totals.economic,cash:f.expected.totals.cash});
   eq(r,f.expected,key+' '+f.id);eq(authoritative(key,f.p,true),r,'replay '+f.id);if(reference)eq(r,reference,'cross '+f.id);else reference=r;
   need(JSON.stringify(f.p)===before,'mutation '+key+' '+f.id);results[key].valid++;
  }
 }
 for(const key of Object.keys(engines))for(const n of neg){reject(()=>authoritative(key,n.p,n.confirmed,n.claim),n.code);results[key].rejected++}
 const p={inputs:[{id:'a',value:'1',unit:'MAD',certainty:'CONFIRMED'}],nodes:[{id:'later',op:'ADD',args:['a','a'],stage:'cash'},{id:'earlier',op:'ADD',args:['later','a'],stage:'purchase'}],outputs:['earlier']};
 need(engines.A(p).earlier.value==='3/1'&&engines.B(p).earlier.value==='3/1','cross stage A/B');reject(()=>engines.C(p),'STAGE_ORDER');
 const worst=fixtures.find(f=>f.family==='service'),performanceMs={};
 for(const key of Object.keys(engines)){const times=[];for(let i=0;i<5;i++)authoritative(key,worst.p,true);for(let i=0;i<25;i++){const t=performance.now();authoritative(key,worst.p,true);times.push(performance.now()-t)}times.sort((a,b)=>a-b);performanceMs[key]=times[23];need(times[23]<=100,'authority p95 >100ms '+key)}
 return {fixtures:fixtures.length,scenarioPairs:pairs.size,families:[...new Set(fixtures.map(f=>f.family))],negative:neg.length,results,composition:{A:true,B:true,C:false},p95ms:performanceMs,scope:'authority contract prototype; not full product ledger'};
}
