// L06D documentary preflight only. No authority, rate selection, tax calculation or runtime import.
import {createHash} from 'node:crypto';
import {day} from '../../src/domain/smartCalculator/fiscal.ts';
import {record,list,identifier,description,decimal,fail} from '../../src/domain/smartCalculator/inputs.ts';
import {canonical} from '../../src/domain/smartCalculator/models.ts';
import {fromDecimal} from '../../src/domain/smartCalculator/exact.ts';
const deny=code=>fail('FISCAL_DOC_'+code);
const hash=b=>createHash('sha256').update(b).digest('hex');
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)?x:deny('HASH');
const country=x=>typeof x==='string'&&/^[A-Z]{2}$/.test(x)?x:deny('COUNTRY');
const kinds=['VAT_RATE','VAT_RECOVERY','IMPORT_DUTY','IMPORT_VAT','CUSTOMS_FX'];
const scopeKeys=['jurisdiction','kind','product','origin','regime','basis','currencyPair'];
function scope(raw){
 const x=record(raw,scopeKeys);
 country(x.jurisdiction);if(!kinds.includes(x.kind))deny('KIND');
 description(x.product);description(x.regime);description(x.basis);
 const isImport=x.kind.startsWith('IMPORT_')||x.kind==='CUSTOMS_FX';
 if(isImport){country(x.origin);if(!/^\d{6,10}$/.test(x.product))deny('PRODUCT');}
 else if(x.origin!==null)deny('ORIGIN');
 if(x.kind==='CUSTOMS_FX'){if(typeof x.currencyPair!=='string'||!/^[A-Z]{3}\/[A-Z]{3}$/.test(x.currencyPair))deny('PAIR');}
 else if(x.currencyPair!==null)deny('PAIR');
 return {...x};
}
function source(raw){
 const x=record(raw,['authority','reference','edition','locator','sha256']);
 description(x.authority);description(x.reference);description(x.edition);description(x.locator);sha(x.sha256);
 return {...x};
}
function candidate(raw){
 const x=record(raw,['id','revision','scope','value','effectiveFrom','effectiveThrough','checkedOn','reviewBy','sources','requiredEvidence','method','status']);
 identifier(x.id);if(!Number.isSafeInteger(x.revision)||x.revision<1||x.revision>10000)deny('REVISION');
 if(x.status!=='DOCUMENTARY_CANDIDATE')deny('STATUS');
 const sc=scope(x.scope),value=decimal(x.value);
 if(value.startsWith('-')||sc.kind==='CUSTOMS_FX'&&value==='0')deny('VALUE');
 const fraction=fromDecimal(value);
 if(['VAT_RATE','VAT_RECOVERY','IMPORT_VAT'].includes(sc.kind)&&fraction.n>fraction.d)deny('FRACTION');
 const start=day(x.effectiveFrom),end=x.effectiveThrough===null?null:day(x.effectiveThrough),checked=day(x.checkedOn),review=day(x.reviewBy);
 if(end!==null&&end<start||review<checked)deny('DATES');
 const sources=list(x.sources,10).map(source);
 if(sources.length<2||new Set(sources.map(s=>s.sha256)).size!==sources.length||new Set(sources.map(s=>s.authority)).size<2)deny('SOURCES');
 const requiredEvidence=list(x.requiredEvidence,20).map(identifier);
 if(!requiredEvidence.length||new Set(requiredEvidence).size!==requiredEvidence.length)deny('EVIDENCE');
 description(x.method);
 return {...x,scope:sc,value,sources,requiredEvidence};
}
export function parseDocumentaryRegistry(raw){
 const r=record(raw,['version','candidates']);if(r.version!==1)deny('VERSION');
 const candidates=list(r.candidates,500).map(candidate),seen=new Map();
 for(const c of candidates){
  const previous=seen.get(c.id);
  if(c.revision!==(previous?.revision??0)+1||previous&&canonical(previous.scope)!==canonical(c.scope)||previous&&c.checkedOn<previous.checkedOn)deny('HISTORY');
  seen.set(c.id,c);
 }
 return {version:1,candidates};
}
export function appendDocumentaryCandidate(raw,next){
 const registry=parseDocumentaryRegistry(raw);
 return parseDocumentaryRegistry({version:1,candidates:[...registry.candidates,next]});
}
// Source bytes supplied by the operator, not downloaded by this tool. Hash equality is not official provenance.
export function verifyDocumentarySourceBytes(raw,files){
 const c=candidate(raw);
 if(!Array.isArray(files)||files.length!==c.sources.length||Object.keys(files).length!==files.length||Array.from(files).some(b=>!(b instanceof Uint8Array)))deny('SOURCE_FILES');
 const observed=files.map(b=>{
  if(!(b instanceof Uint8Array)||b.length<1||b.length>20*1024*1024)deny('SOURCE_SIZE');
  return hash(b);
 });
 if(observed.some((h,i)=>h!==c.sources[i].sha256))deny('SOURCE_MISMATCH');
 return {status:'BYTES_MATCH_ONLY',candidateId:c.id,revision:c.revision,hashes:observed,authorityVerified:false,admission:'HOLD'};
}
// Query has separate tax-event date and observation date. Exact matching only; never prefer a revision silently.
// Superseded revisions stay available for historical inspection; a candidate is never returned as a usable rate.
export function documentaryPreflight(raw,query){
 const registry=parseDocumentaryRegistry(raw),q=record(query,['scope','eventDate','observedOn','evidenceIds']),sc=scope(q.scope);
 const event=day(q.eventDate),observed=day(q.observedOn);
 const evidence=list(q.evidenceIds,100).map(identifier);if(new Set(evidence).size!==evidence.length)deny('DUPLICATE_EVIDENCE');
 const matches=registry.candidates.filter(c=>canonical(c.scope)===canonical(sc));
 const last=new Map();for(const c of matches)last.set(c.id,c);
 const effective=[...last.values()].filter(c=>c.effectiveFrom<=event&&(c.effectiveThrough===null||event<=c.effectiveThrough));
 const supersededEffective=matches.filter(c=>last.get(c.id).revision!==c.revision&&c.effectiveFrom<=event&&(c.effectiveThrough===null||event<=c.effectiveThrough)&&!effective.some(v=>v.id===c.id));
 const result=(reason,candidates=[])=>({status:'HOLD',reason,candidates:candidates.map(c=>({id:c.id,revision:c.revision})),usableRate:null,manualFallback:'EXPLICIT_ONLY',execution:'DISABLED',expertApproval:'NOT_VERIFIED'});
 if(event>observed)return result('FUTURE_EVENT');
 if(!matches.length)return result('NO_EXACT_SCOPE');
 if(supersededEffective.length)return result('HISTORICAL_REVISION_REVIEW_REQUIRED',supersededEffective);
 if(!effective.length)return result('NO_EFFECTIVE_CANDIDATE');
 if(effective.length!==1)return result('CONFLICT',effective);
 const c=effective[0];
 if(c.checkedOn>observed)return result('NOT_YET_CHECKED',[c]);
 if(observed>c.reviewBy)return result('REVIEW_EXPIRED',[c]);
 if(c.requiredEvidence.some(e=>!evidence.includes(e)))return result('MISSING_EVIDENCE',[c]);
 return result('DOCUMENTARY_CANDIDATE_ONLY',[c]);
}
export function historicalDocumentaryCandidate(raw,id,revision){
 const r=parseDocumentaryRegistry(raw);identifier(id);
 if(!Number.isSafeInteger(revision)||revision<1)deny('REVISION');
 const c=r.candidates.find(c=>c.id===id&&c.revision===revision);
 if(!c)deny('NOT_FOUND');
 return {status:'HISTORICAL_DOCUMENTARY_ONLY',candidate:c,admission:'HOLD',execution:'DISABLED'};
}
