// SC-L05A/B. Pure deterministic graph and authoritative ledger. No I/O or fiscal defaults.
import {parseContract,type Contract,type Role,type LedgerOperation} from './contract.ts';
import {fail} from './inputs.ts';
import {rational,fromDecimal,add,sub,mul,div,quantize,allocate,type Rational} from './exact.ts';
import {type Result,type TrustedEvaluator} from './snapshot.ts';
export type Trace={state:'confirmed'|'estimated'|'unknown';value:Rational|null;inputs:string[];conversions:string[];missing:string[];estimates:string[]};
export type Bucket={bucketId:string;currency:string;role:Role;scale:number;minor:string};
export type Evaluation={metrics:{ref:string;trace:Trace;authority:'NON_AUTHORITATIVE'}[];ledger:{state:'complete'|'estimated'|'incomplete';missing:string[];estimates:string[];postings:Result['postings'];buckets:Bucket[]}|null};
const sort=(xs:Iterable<string>)=>[...new Set(xs)].sort();
const union=(xs:Trace[],key:'inputs'|'conversions'|'missing'|'estimates')=>sort(xs.flatMap(x=>x[key]));
function trace(value:Rational|null,parts:Trace[],conversion?:string):Trace{
  const missing=union(parts,'missing'),estimates=union(parts,'estimates');
  return {state:missing.length?'unknown':estimates.length?'estimated':'confirmed',value,inputs:union(parts,'inputs'),conversions:sort([...union(parts,'conversions'),...(conversion?[conversion]:[])]),missing,estimates};
}
const checked=(n:bigint)=>rational(n).n;
export function evaluate(input:unknown):Evaluation{
  const c=parseContract(input),memo=new Map<string,Trace>(),variables=new Map(c.inputs.variables.map(x=>[x.id,x])),formulas=new Map(c.formulas.map(x=>[x.id,x])),conversions=new Map(c.inputs.conversions.map(x=>[x.id,x]));
  function get(id:string):Trace{
    const cached=memo.get(id);if(cached)return cached;
    const v=variables.get(id);let result:Trace;
    if(v){const state=v.value.state;result={state,value:v.value.state==='unknown'?null:fromDecimal(v.value.decimal),inputs:[id],conversions:[],missing:state==='unknown'?[id]:[],estimates:state==='estimated'?[id]:[]};}
    else {
      const f=formulas.get(id);if(!f)return fail('REF');
      if(f.op==='CONVERT'){
        const a=get(f.arg),conv=conversions.get(f.conversionId);if(!conv)return fail('CONVERSION_REF');
        result=trace(a.value===null?null:mul(a.value,fromDecimal(conv.factor)),[a],conv.id);
      }else if(f.op==='ROUND'){
        const a=get(f.arg);result=trace(a.value===null?null:rational(quantize(a.value,f.scale,f.mode),10n**BigInt(f.scale)),[a]);
      }else{
        const a=get(f.args[0]),b=get(f.args[1]);
        if(f.op==='DIV'&&b.value?.n===0n)return fail('DIV_ZERO');
        const value=a.value===null||b.value===null?null:({ADD:add,SUB:sub,MUL:mul,DIV:div}[f.op])(a.value,b.value);
        result=trace(value,[a,b]);
      }
    }
    memo.set(id,result);return result;
  }
  // Evaluate every declared formula, consistent with L04 review policy.
  for(const f of c.formulas)get(f.id);
  const metrics=c.metrics.map(ref=>({ref,trace:get(ref),authority:'NON_AUTHORITATIVE' as const}));
  if(!c.ledger.sources.length)return {metrics,ledger:null};
  const sourceTraces=c.ledger.sources.map(s=>get(s.variableId));
  const weights=c.ledger.operations.flatMap(op=>op.op==='SPLIT'?op.outputs.map(x=>get(x.weightRef)):[]);
  for(const w of weights)if(w.value!==null&&w.value.n<=0n)return fail('WEIGHTS');
  const missing=sort([...union(sourceTraces,'missing'),...union(weights,'missing'),...c.ledger.sources.filter(s=>get(s.variableId).state==='estimated').map(s=>s.variableId)]);
  const estimates=union(weights,'estimates');
  // No partial authoritative totals; sources must be confirmed.
  if(missing.length)return {metrics,ledger:{state:'incomplete',missing,estimates,postings:[],buckets:[]}};
  type Token={currency:string;role:Role;origins:Map<string,bigint>};
  const tokens=new Map<string,Token>(),producers=new Map<string,LedgerOperation>(),done=new Set<string>(),consumed=new Set<string>(),expected=new Map<string,bigint>();
  const policies=new Map(c.ledger.rounding.map(p=>[p.currency,p]));
  let work=0;const tick=(n=1)=>{work+=n;if(work>100000)return fail('LEDGER_BUDGET');};
  for(const s of c.ledger.sources){
    const v=variables.get(s.variableId);if(!v||v.unit.kind!=='money')return fail('SOURCE_UNIT');
    const p=policies.get(v.unit.currency),a=get(v.id).value;if(!p||a===null)return fail('SOURCE_VALUE');
    const n=quantize(a,p.scale,p.mode);expected.set(s.id,n);tokens.set(s.id,{currency:v.unit.currency,role:s.role,origins:new Map([[s.id,n]])});
  }
  for(const op of c.ledger.operations)for(const id of op.op==='SPLIT'?op.outputs.map(x=>x.tokenId):[op.output])producers.set(id,op);
  function spend(id:string):Token{
    const t=token(id);if(consumed.has(id))return fail('DOUBLE_SPEND');consumed.add(id);return t;
  }
  function token(id:string):Token{
    const t=tokens.get(id);if(t)return t;
    const op=producers.get(id);if(!op||done.has(op.id))return fail('TOKEN_REF');
    if(op.op==='TRANSFER'){
      const a=spend(op.input);tick(a.origins.size);tokens.set(op.output,a);
    }else if(op.op==='MERGE'){
      const incoming=op.inputs.map(spend),a=incoming[0],origins=new Map<string,bigint>();
      for(const x of incoming){if(x.currency!==a.currency||x.role!==a.role)return fail('LEDGER_MIX');
        for(const [k,n] of x.origins){tick();origins.set(k,checked((origins.get(k)??0n)+n));}}
      tokens.set(op.output,{currency:a.currency,role:a.role,origins});
    }else{
      const a=spend(op.input),ws=op.outputs.map(o=>{const value=get(o.weightRef).value;if(value===null)return fail('WEIGHTS');return {id:o.tokenId,weight:value};});
      tick(a.origins.size*ws.length);
      for(const o of op.outputs)tokens.set(o.tokenId,{currency:a.currency,role:a.role,origins:new Map()});
      for(const [sourceId,n] of a.origins)for(const part of allocate(n,ws))tokens.get(part.id)!.origins.set(sourceId,part.minor);
    }
    done.add(op.id);const result=tokens.get(id);if(!result)return fail('TOKEN_REF');return result;
  }
  const totals=new Map<string,bigint>(),buckets=new Map<string,Bucket>();
  const postings=c.ledger.terminals.map(t=>{
    const a=spend(t.tokenId),p=policies.get(a.currency);if(!p)return fail('ROUND_CURRENCY');
    const key=JSON.stringify([t.bucketId,a.currency,a.role]),previous=buckets.get(key);
    let sum=0n;const origins=[...a.origins].sort(([x],[y])=>x<y?-1:x>y?1:0).map(([sourceId,n])=>{tick();sum=checked(sum+n);totals.set(sourceId,checked((totals.get(sourceId)??0n)+n));return {sourceId,minor:n.toString()};});
    buckets.set(key,{bucketId:t.bucketId,currency:a.currency,role:a.role,scale:p.scale,minor:checked(BigInt(previous?.minor??'0')+sum).toString()});
    return {tokenId:t.tokenId,origins};
  }).sort((a,b)=>a.tokenId<b.tokenId?-1:a.tokenId>b.tokenId?1:0);
  if(consumed.size!==tokens.size||done.size!==c.ledger.operations.length||[...expected].some(([k,n])=>totals.get(k)!==n))return fail('CONSERVATION');
  return {metrics,ledger:{state:estimates.length?'estimated':'complete',missing:[],estimates,postings,buckets:[...buckets.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,b])=>b)}};
}
export const engineV1:TrustedEvaluator=Object.freeze({version:'scEngineV1',evaluate(c:Readonly<Contract>):Result{
  const e=evaluate(c);if(e.ledger?.state==='incomplete')return fail('INCOMPLETE_LEDGER');
  const metrics=e.metrics.map(m=>{const v=m.trace.value;if(v===null)return fail('UNKNOWN_REQUIRED');return {ref:m.ref,n:v.n.toString(),d:v.d.toString()};});
  return {metrics,postings:e.ledger?.postings??[]};
}});
