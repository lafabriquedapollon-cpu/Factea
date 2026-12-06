// SC-L04D — native wire format and reviewed replay boundary. No storage, signatures or transfer.
import {parseContract,terminalOrigins,type Contract} from './contract.ts';
import {record,list,identifier,fail} from './inputs.ts';
import {fromDecimal,quantize,rational} from './exact.ts';
export type Draft={schema:1;kind:'draft';simulationId:string;revision:number;contract:Contract};
export type Review={reviewId:string;reviewedAt:string;acknowledgedEstimates:string[]};
export type MetricResult={ref:string;n:string;d:string};
export type Posting={tokenId:string;origins:{sourceId:string;minor:string}[]};
export type Result={metrics:MetricResult[];postings:Posting[]};
export type Validated={schema:1;kind:'validated';simulationId:string;revision:number;contract:Contract;engineVersion:string;review:Review;result:Result};
export type TrustedEvaluator={version:string;evaluate:(contract:Readonly<Contract>)=>unknown};
const MAX_WIRE=1024*1024;
function revision(v:unknown):number{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<1)return fail('REVISION');return v;}
function freeze<T>(v:T):T{if(v&&typeof v==='object'){for(const x of Object.values(v))freeze(x);Object.freeze(v);}return v;}
function canonical(v:unknown):string{
  if(v===null||typeof v==='string'||typeof v==='boolean')return JSON.stringify(v);
  if(typeof v==='number'&&Number.isSafeInteger(v))return JSON.stringify(v);
  if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
  if(v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype){const o=v as Record<string,unknown>;return '{'+Object.keys(o).sort().map(k=>JSON.stringify(k)+':'+canonical(o[k])).join(',')+'}';}
  return fail('WIRE_TYPE');
}
function wire(v:unknown):string{const s=canonical(v);if(new TextEncoder().encode(s).length>MAX_WIRE)return fail('WIRE_SIZE');return s;}
function read(s:unknown):unknown{if(typeof s!=='string'||s.length>MAX_WIRE||new TextEncoder().encode(s).length>MAX_WIRE)return fail('WIRE_SIZE');try{return JSON.parse(s);}catch{return fail('WIRE_JSON');}}
export function parseDraft(v:unknown):Draft{
  const o=record(v,['schema','kind','simulationId','revision','contract']);if(o.schema!==1||o.kind!=='draft')return fail('DRAFT');
  const d:Draft={schema:1,kind:'draft',simulationId:identifier(o.simulationId),revision:revision(o.revision),contract:parseContract(o.contract)};wire(d);return freeze(d);
}
export function exportDraft(draft:unknown):string{return wire(parseDraft(draft));}
export function importDraft(s:string):Draft{const d=parseDraft(read(s));if(wire(d)!==s)return fail('NONCANONICAL_WIRE');return d;}
function review(value:unknown,c:Contract):Review{
  const o=record(value,['reviewId','reviewedAt','acknowledgedEstimates']);
  const at=o.reviewedAt;if(typeof at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(at))return fail('REVIEW_DATE');
  const d=new Date(at);if(!Number.isFinite(d.getTime())||d.toISOString()!==at)return fail('REVIEW_DATE');
  const ids=list(o.acknowledgedEstimates).map(identifier);if(new Set(ids).size!==ids.length)return fail('REVIEW_DUP');
  const refs=new Set(c.metrics);
  for(const f of c.formulas){if(f.op==='CONVERT'||f.op==='ROUND')refs.add(f.arg);else f.args.forEach(x=>refs.add(x));}
  for(const op of c.ledger.operations)if(op.op==='SPLIT')op.outputs.forEach(x=>refs.add(x.weightRef));
  const sourceRefs=new Set(c.ledger.sources.map(s=>s.variableId));
  const estimates=new Set<string>();
  for(const v of c.inputs.variables){
    if(sourceRefs.has(v.id)&&v.value.state!=='confirmed')return fail('UNCONFIRMED_SOURCE');
    if(!refs.has(v.id))continue;
    if(v.value.state==='unknown')return fail('UNKNOWN_REQUIRED');
    if(v.value.state==='estimated')estimates.add(v.id);
  }
  if(ids.length!==estimates.size||ids.some(id=>!estimates.has(id)))return fail('ESTIMATE_REVIEW');
  return {reviewId:identifier(o.reviewId),reviewedAt:at,acknowledgedEstimates:ids.sort()};
}
function integer(v:unknown):string{if(typeof v!=='string'||v.length>193||!/^-?(?:0|[1-9][0-9]*)$/.test(v)||v==='-0')return fail('INTEGER');return v;}
function result(value:unknown,c:Contract):Result{
  const o=record(value,['metrics','postings']),seen=new Set<string>();
  const metrics:MetricResult[]=list(o.metrics).map(v=>{
    const x=record(v,['ref','n','d']),ref=identifier(x.ref),n=integer(x.n),d=integer(x.d);
    if(!c.metrics.includes(ref)||seen.has(ref))return fail('METRIC_REF');seen.add(ref);
    const r=rational(BigInt(n),BigInt(d));if(r.n.toString()!==n||r.d.toString()!==d)return fail('NONCANONICAL_RATIONAL');return {ref,n,d};
  });
  if(seen.size!==c.metrics.length)return fail('MISSING_METRIC');
  const lineage=terminalOrigins(c),total=new Map<string,bigint>(),used=new Set<string>();
  const postings:Posting[]=list(o.postings).map(v=>{
    const x=record(v,['tokenId','origins']),tokenId=identifier(x.tokenId),expected=lineage.get(tokenId);
    if(!expected||used.has(tokenId))return fail('POSTING_REF');used.add(tokenId);
    const originsSeen=new Set<string>();
    const origins=list(x.origins).map(z=>{const y=record(z,['sourceId','minor']),sourceId=identifier(y.sourceId),minor=integer(y.minor);
      if(!expected.has(sourceId)||originsSeen.has(sourceId))return fail('POSTING_ORIGIN');originsSeen.add(sourceId);const amount=BigInt(minor);rational(amount);total.set(sourceId,(total.get(sourceId)??0n)+amount);return {sourceId,minor};});
    if(originsSeen.size!==expected.size)return fail('MISSING_ORIGIN');
    return {tokenId,origins:origins.sort((a,b)=>a.sourceId<b.sourceId?-1:a.sourceId>b.sourceId?1:0)};
  });
  if(used.size!==lineage.size)return fail('MISSING_POSTING');
  for(const source of c.ledger.sources){
    const variable=c.inputs.variables.find(v=>v.id===source.variableId);
    if(!variable||variable.unit.kind!=='money'||variable.value.state!=='confirmed')return fail('UNCONFIRMED_SOURCE');
    const currency=variable.unit.currency,policy=c.ledger.rounding.find(p=>p.currency===currency);if(!policy)return fail('ROUND_CURRENCY');
    const expected=quantize(fromDecimal(variable.value.decimal),policy.scale,policy.mode);
    if(total.get(source.id)!==expected)return fail('CONSERVATION');
    for(const p of postings)for(const origin of p.origins)if(origin.sourceId===source.id&&((expected>=0n&&BigInt(origin.minor)<0n)||(expected<=0n&&BigInt(origin.minor)>0n)))return fail('POSTING_SIGN');
  }
  return {metrics:metrics.sort((a,b)=>a.ref<b.ref?-1:a.ref>b.ref?1:0),postings:postings.sort((a,b)=>a.tokenId<b.tokenId?-1:a.tokenId>b.tokenId?1:0)};
}
// The evaluator is trusted application code injected by L05, NEVER serialized/user-provided.
export function sealReviewedSnapshot(draft:unknown,reviewInput:unknown,engine:TrustedEvaluator):Validated{
  const d=parseDraft(draft),r=review(reviewInput,d.contract),engineVersion=identifier(engine.version);
  const s:Validated={schema:1,kind:'validated',simulationId:d.simulationId,revision:d.revision,contract:d.contract,engineVersion,review:r,result:result(engine.evaluate(d.contract),d.contract)};wire(s);return freeze(s);
}
export function replayValidated(s:string,engine:TrustedEvaluator):Validated{
  const o=record(read(s),['schema','kind','simulationId','revision','contract','engineVersion','review','result']);
  if(o.schema!==1||o.kind!=='validated'||o.engineVersion!==engine.version)return fail('ENGINE_VERSION');
  const v=sealReviewedSnapshot({schema:1,kind:'draft',simulationId:o.simulationId,revision:o.revision,contract:o.contract},o.review,engine);
  if(wire(v)!==s)return fail('REPLAY_MISMATCH');return v;
}
export function exportValidated(v:Validated,engine:TrustedEvaluator):string{const s=wire(v);replayValidated(s,engine);return s;}
export function forkDraft(v:Draft|Validated):Draft{return parseDraft({schema:1,kind:'draft',simulationId:v.simulationId,revision:v.revision+1,contract:v.contract});}
