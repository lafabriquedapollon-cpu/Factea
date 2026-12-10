// SC-L10A candidate: immutable validated versions, mutable CAS drafts, no I/O.
import {record,list,identifier,description,fail} from './inputs.ts';
import {canonical} from './models.ts';
import {scheduledScenario,templateFields,type DemoKind,type TemplateValues} from './demoExamples.ts';
import {parseScenarioCalendar,type ScenarioCalendar} from './calendar.ts';
import {sealComparison,replayComparison} from './scenarios.ts';
export const SC_REGISTRY_LIMIT=8*1024*1024;
export type SimulationDraft={title:string;kind:DemoKind;values:TemplateValues;price:string;favorable:string;adverse:string;sourceText:string;calendar?:ScenarioCalendar};
type Version={revision:number;draft:SimulationDraft;reviewedAt:string;wire:string};
type Simulation={id:string;revision:number;draft:SimulationDraft;versions:Version[]};
// Optional extension: old V15 readers fail closed on a nonempty receipt registry.
export type QuoteReceipt={operationId:string;simulationId:string;simulationRevision:number;documentId:string;reviewSha256:string;createdAt:string};
export type CatalogReceipt={operationId:string;simulationId:string;simulationRevision:number;itemId:string;reviewSha256:string;createdAt:string};
export type CostReceipt={operationId:string;simulationId:string;simulationRevision:number;rateId:string;reviewSha256:string;createdAt:string};
export type SimulationRegistry={schema:1;revision:number;simulations:Simulation[];quoteReceipts?:QuoteReceipt[];catalogReceipts?:CatalogReceipt[];costReceipts?:CostReceipt[];projectReceipts?:ProjectReceipt[]};
export type ProjectReceipt={operationId:string;simulationId:string;simulationRevision:number;projectId:string;reviewSha256:string;createdAt:string};
export const projectId=(operationId:unknown)=>'sc-project-'+identifier(operationId);
function parseProjectReceipt(input:unknown,simulations:Simulation[]):ProjectReceipt{
 const x=record(input,['operationId','simulationId','simulationRevision','projectId','reviewSha256','createdAt']);
 const operationId=identifier(x.operationId),pid=projectId(operationId);
 if(x.projectId!==pid)return fail('SC_TRANSFER_RECEIPT');
 const q=parseQuoteReceipt({operationId,simulationId:x.simulationId,simulationRevision:x.simulationRevision,documentId:quoteDocumentId(operationId),reviewSha256:x.reviewSha256,createdAt:x.createdAt},simulations);
 return {operationId,simulationId:q.simulationId,simulationRevision:q.simulationRevision,projectId:pid,reviewSha256:q.reviewSha256,createdAt:q.createdAt};
}
export const costRateId=(operationId:unknown)=>'sc-rate-'+identifier(operationId);
function parseCostReceipt(input:unknown,simulations:Simulation[]):CostReceipt{
 const x=record(input,['operationId','simulationId','simulationRevision','rateId','reviewSha256','createdAt']);
 const operationId=identifier(x.operationId),rateId=costRateId(operationId);
 if(x.rateId!==rateId)return fail('SC_TRANSFER_RECEIPT');
 const q=parseQuoteReceipt({operationId,simulationId:x.simulationId,simulationRevision:x.simulationRevision,documentId:quoteDocumentId(operationId),reviewSha256:x.reviewSha256,createdAt:x.createdAt},simulations);
 return {operationId,simulationId:q.simulationId,simulationRevision:q.simulationRevision,rateId,reviewSha256:q.reviewSha256,createdAt:q.createdAt};
}
export const catalogItemId=(operationId:unknown)=>'sc-item-'+identifier(operationId);
function parseCatalogReceipt(input:unknown,simulations:Simulation[]):CatalogReceipt{
 const x=record(input,['operationId','simulationId','simulationRevision','itemId','reviewSha256','createdAt']);
 const operationId=identifier(x.operationId),itemId=catalogItemId(operationId);
 if(x.itemId!==itemId)return fail('SC_TRANSFER_RECEIPT');
 const q=parseQuoteReceipt({operationId,simulationId:x.simulationId,simulationRevision:x.simulationRevision,documentId:quoteDocumentId(operationId),reviewSha256:x.reviewSha256,createdAt:x.createdAt},simulations);
 return {operationId,simulationId:q.simulationId,simulationRevision:q.simulationRevision,itemId,reviewSha256:q.reviewSha256,createdAt:q.createdAt};
}
export const quoteDocumentId=(operationId:unknown)=>'sc-quote-'+identifier(operationId);
function parseQuoteReceipt(input:unknown,simulations:Simulation[]):QuoteReceipt{
 const x=record(input,['operationId','simulationId','simulationRevision','documentId','reviewSha256','createdAt']);
 const operationId=identifier(x.operationId),simulationId=identifier(x.simulationId),simulationRevision=integer(x.simulationRevision,1),documentId=quoteDocumentId(operationId),createdAt=date(x.createdAt);
 if(x.documentId!==documentId||typeof x.reviewSha256!=='string'||!/^[0-9a-f]{64}$/.test(x.reviewSha256)||!simulations.find(s=>s.id===simulationId)?.versions.some(v=>v.revision===simulationRevision))return fail('SC_TRANSFER_RECEIPT');
 return {operationId,simulationId,simulationRevision,documentId,reviewSha256:x.reviewSha256,createdAt};
}
const enc=new TextEncoder();
const integer=(x:unknown,min=0)=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<1000000000?x:fail('SC_REVISION');
const text=(x:unknown,max:number)=>typeof x==='string'&&x.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(x)?x:fail('SC_TEXT');
const date=(x:unknown)=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x?x:fail('SC_DATE');
export function parseSimulationDraft(input:unknown):SimulationDraft{
 const hasCalendar=!!input&&typeof input==='object'&&Object.hasOwn(input,'calendar');
 const x=record(input,['title','kind','values','price','favorable','adverse','sourceText',...(hasCalendar?['calendar']:[])]);
 if(x.kind!=='TENDER'&&x.kind!=='IMPORT_DISTRIBUTION')return fail('SC_KIND');
 const keys=templateFields(x.kind).map(([id])=>id),raw=record(x.values,keys);
 return {title:description(x.title),kind:x.kind,values:Object.fromEntries(keys.map(k=>[k,text(raw[k],32)])),price:text(x.price,32),favorable:text(x.favorable,32),adverse:text(x.adverse,32),sourceText:text(x.sourceText,8192),...(hasCalendar?{calendar:parseScenarioCalendar(x.kind,x.calendar)}:{})};
}
// Bounded process-local memo of deterministic expected wires, never imported bytes.
// A hit requires exact canonical identity AND the complete expected wire is still compared.
// No persistent cache, no digest shortcuts, no acceptance of unvalidated snapshots.
const snapshotMemo=new Map<string,{wire:string;cost:number}>();
let memoBytes=0;
const MEMO_LIMIT=16*1024*1024;
function snapshot(id:string,revision:number,d:SimulationDraft,reviewedAt:string){
 const key=canonical({id,revision,d,reviewedAt}),hit=snapshotMemo.get(key);
 if(hit){snapshotMemo.delete(key);snapshotMemo.set(key,hit);return hit.wire;}
 const wire=computeSnapshot(id,revision,d,reviewedAt);
 const cost=2*(key.length+wire.length); // conservative UTF-16 storage bound, plus at most 100 map entries
 if(cost<=MEMO_LIMIT){
  while(snapshotMemo.size>=100||memoBytes+cost>MEMO_LIMIT){const oldest=snapshotMemo.keys().next().value;if(oldest===undefined)break;memoBytes-=snapshotMemo.get(oldest)!.cost;snapshotMemo.delete(oldest);}
  snapshotMemo.set(key,{wire,cost});memoBytes+=cost;
 }
 return wire;
}
function computeSnapshot(id:string,revision:number,d:SimulationDraft,reviewedAt:string){
 const scenario=(price:string)=>{const s=scheduledScenario(d.kind,price,d.values,d.calendar,reviewedAt);return {...s,draft:{...s.draft,simulationId:id,revision},review:{...s.review,reviewedAt}};};
 return sealComparison({schema:1,central:scenario(d.price),favorable:scenario(d.favorable),adverse:scenario(d.adverse)});
}
export const emptySimulationRegistry=():SimulationRegistry=>({schema:1,revision:0,simulations:[]});
export function parseSimulationRegistry(input:unknown):SimulationRegistry{
 const hasReceipts=!!input&&typeof input==='object'&&Object.hasOwn(input,'quoteReceipts');
 const hasCatalog=!!input&&typeof input==='object'&&Object.hasOwn(input,'catalogReceipts');
 const hasCost=!!input&&typeof input==='object'&&Object.hasOwn(input,'costReceipts');
 const hasProject=!!input&&typeof input==='object'&&Object.hasOwn(input,'projectReceipts');
 const x=record(input,['schema','revision','simulations',...(hasReceipts?['quoteReceipts']:[]),...(hasCatalog?['catalogReceipts']:[]),...(hasCost?['costReceipts']:[]),...(hasProject?['projectReceipts']:[])]);if(x.schema!==1)return fail('SC_SCHEMA');
 // Callers store JSON/IDB data; bound bytes before replay and cap total history.
 if(enc.encode(JSON.stringify(x)).length>SC_REGISTRY_LIMIT)return fail('SC_BUDGET');
 const revision=integer(x.revision),ids=new Set<string>();let total=0;
 const simulations=list(x.simulations,100).map(v=>{
  const s=record(v,['id','revision','draft','versions']),id=identifier(s.id),rev=integer(s.revision,1),draft=parseSimulationDraft(s.draft);
  if(ids.has(id))return fail('SC_DUP_ID');ids.add(id);let previous=0;
  const versions=list(s.versions,100).map(v=>{
   if(++total>100)return fail('SC_HISTORY_LIMIT');
   const q=record(v,['revision','draft','reviewedAt','wire']),r=integer(q.revision,1),d=parseSimulationDraft(q.draft),at=date(q.reviewedAt);
   if(r<=previous||r>rev||typeof q.wire!=='string'||q.wire!==snapshot(id,r,d,at))return fail('SC_HISTORY');
   if(r===rev&&canonical(d)!==canonical(draft))return fail('SC_HISTORY');previous=r;
   return {revision:r,draft:d,reviewedAt:at,wire:q.wire};
  });
  return {id,revision:rev,draft,versions};
 });
 const receipts=hasReceipts?list(x.quoteReceipts,100).map(v=>parseQuoteReceipt(v,simulations)):[];
 const catalog=hasCatalog?list(x.catalogReceipts,100).map(v=>parseCatalogReceipt(v,simulations)):[];
 const costs=hasCost?list(x.costReceipts,100).map(v=>parseCostReceipt(v,simulations)):[];
 const projects=hasProject?list(x.projectReceipts,100).map(v=>parseProjectReceipt(v,simulations)):[];
 const operations=[...receipts,...catalog,...costs,...projects].map(v=>v.operationId);
 if(hasReceipts&&!receipts.length||hasCatalog&&!catalog.length||hasCost&&!costs.length||hasProject&&!projects.length||operations.length>100||new Set(operations).size!==operations.length||receipts.some((r,i)=>i>0&&receipts[i-1].operationId>=r.operationId)||catalog.some((r,i)=>i>0&&catalog[i-1].operationId>=r.operationId)||costs.some((r,i)=>i>0&&costs[i-1].operationId>=r.operationId)||projects.some((r,i)=>i>0&&projects[i-1].operationId>=r.operationId))return fail('SC_TRANSFER_RECEIPT');
 if(simulations.some((s,i)=>i>0&&simulations[i-1].id>=s.id)||revision!==simulations.reduce((n,s)=>n+s.revision+s.versions.length,0)+operations.length)return fail('SC_REGISTRY_ORDER');
 return {schema:1,revision,simulations,...(receipts.length?{quoteReceipts:receipts}:{}),...(catalog.length?{catalogReceipts:catalog}:{}),...(costs.length?{costReceipts:costs}:{}),...(projects.length?{projectReceipts:projects}:{})};
}
export function mutateSimulationRegistry(input:unknown,expected:unknown,command:unknown):SimulationRegistry{
 const r=parseSimulationRegistry(input);if(integer(expected)!==r.revision)return fail('SC_CAS');
 const kind=(command as {kind?:unknown}|null)?.kind;
 if(kind==='CREATE'){
  const c=record(command,['kind','id','draft']),id=identifier(c.id);if(r.simulations.some(s=>s.id===id))return fail('SC_DUP_ID');
  r.simulations.push({id,revision:1,draft:parseSimulationDraft(c.draft),versions:[]});
 }else if(kind==='AUTOSAVE'||kind==='VALIDATE'||kind==='DUPLICATE'){
  const c=record(command,kind==='AUTOSAVE'?['kind','id','expectedRevision','draft']:kind==='VALIDATE'?['kind','id','expectedRevision','reviewedAt','acknowledged']:['kind','id','expectedRevision','newId','title']);
  const s=r.simulations.find(s=>s.id===identifier(c.id));if(!s||s.revision!==integer(c.expectedRevision,1))return fail('SC_CAS');
  if(kind==='AUTOSAVE'){s.draft=parseSimulationDraft(c.draft);s.revision++;}
  else if(kind==='DUPLICATE'){const id=identifier(c.newId);if(r.simulations.some(s=>s.id===id))return fail('SC_DUP_ID');r.simulations.push({id,revision:1,draft:parseSimulationDraft({...s.draft,title:c.title}),versions:[]});}
  else{
   if(c.acknowledged!==true||s.versions.some(v=>v.revision===s.revision))return fail('SC_REVIEW');
   const reviewedAt=date(c.reviewedAt);const wire=snapshot(s.id,s.revision,s.draft,reviewedAt);replayComparison(wire);
   s.versions.push({revision:s.revision,draft:structuredClone(s.draft),reviewedAt,wire});
  }
 }else return fail('SC_COMMAND');
 r.revision++;r.simulations.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 return parseSimulationRegistry(r);
}

export function appendQuoteReceipt(input:unknown,expected:number,receipt:unknown):SimulationRegistry{
 const r=parseSimulationRegistry(input);if(r.revision!==expected)return fail('SC_CAS');
 const q=parseQuoteReceipt(receipt,r.simulations),receipts=r.quoteReceipts??[];
 if([...receipts,...(r.catalogReceipts??[]),...(r.costReceipts??[]),...(r.projectReceipts??[])].some(x=>x.operationId===q.operationId))return fail('SC_TRANSFER_DUPLICATE');
 return parseSimulationRegistry({...r,revision:r.revision+1,quoteReceipts:[...receipts,q].sort((a,b)=>a.operationId<b.operationId?-1:a.operationId>b.operationId?1:0)});
}

export function appendCatalogReceipt(input:unknown,expected:number,receipt:unknown):SimulationRegistry{
 const r=parseSimulationRegistry(input);if(r.revision!==expected)return fail('SC_CAS');
 const q=parseCatalogReceipt(receipt,r.simulations),receipts=r.catalogReceipts??[];
 if([...receipts,...(r.quoteReceipts??[]),...(r.costReceipts??[]),...(r.projectReceipts??[])].some(x=>x.operationId===q.operationId))return fail('SC_TRANSFER_DUPLICATE');
 return parseSimulationRegistry({...r,revision:r.revision+1,catalogReceipts:[...receipts,q].sort((a,b)=>a.operationId<b.operationId?-1:a.operationId>b.operationId?1:0)});
}

export function appendCostReceipt(input:unknown,expected:number,receipt:unknown):SimulationRegistry{
 const r=parseSimulationRegistry(input);if(r.revision!==expected)return fail('SC_CAS');
 const q=parseCostReceipt(receipt,r.simulations),receipts=r.costReceipts??[];
 if([...receipts,...(r.quoteReceipts??[]),...(r.catalogReceipts??[]),...(r.projectReceipts??[])].some(x=>x.operationId===q.operationId))return fail('SC_TRANSFER_DUPLICATE');
 return parseSimulationRegistry({...r,revision:r.revision+1,costReceipts:[...receipts,q].sort((a,b)=>a.operationId<b.operationId?-1:a.operationId>b.operationId?1:0)});
}

export function appendProjectReceipt(input:unknown,expected:number,receipt:unknown):SimulationRegistry{
 const r=parseSimulationRegistry(input);if(r.revision!==expected)return fail('SC_CAS');
 const q=parseProjectReceipt(receipt,r.simulations),receipts=r.projectReceipts??[];
 if([...receipts,...(r.quoteReceipts??[]),...(r.catalogReceipts??[]),...(r.costReceipts??[])].some(x=>x.operationId===q.operationId))return fail('SC_TRANSFER_DUPLICATE');
 return parseSimulationRegistry({...r,revision:r.revision+1,projectReceipts:[...receipts,q].sort((a,b)=>a.operationId<b.operationId?-1:a.operationId>b.operationId?1:0)});
}

// Conservative merge: a higher draft revision alone does not prove ancestry.
// Only distinct IDs, identical drafts at the same revision and compatible validated histories merge.
export function mergeSimulationRegistries(local:unknown,incoming:unknown):SimulationRegistry{
 const a=parseSimulationRegistry(local),b=parseSimulationRegistry(incoming),map=new Map(a.simulations.map(s=>[s.id,s]));
 for(const row of b.simulations){
  const old=map.get(row.id);if(!old){map.set(row.id,row);continue;}
  if(old.revision!==row.revision||canonical(old.draft)!==canonical(row.draft))return fail('SC_MERGE_CONFLICT');
  const versions=new Map(old.versions.map(v=>[v.revision,v]));
  for(const v of row.versions){const prior=versions.get(v.revision);if(prior&&canonical(prior)!==canonical(v))return fail('SC_MERGE_CONFLICT');versions.set(v.revision,v);}
  map.set(row.id,{...old,versions:[...versions.values()].sort((x,y)=>x.revision-y.revision)});
 }
 const simulations=[...map.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 const receiptMap=new Map((a.quoteReceipts??[]).map(r=>[r.operationId,r]));
 for(const r of b.quoteReceipts??[]){const old=receiptMap.get(r.operationId);if(old&&canonical(old)!==canonical(r))return fail('SC_TRANSFER_RECEIPT_CONFLICT');receiptMap.set(r.operationId,r);}
 const quoteReceipts=[...receiptMap.values()].sort((x,y)=>x.operationId<y.operationId?-1:x.operationId>y.operationId?1:0);
 const catalogMap=new Map((a.catalogReceipts??[]).map(r=>[r.operationId,r]));
 for(const r of b.catalogReceipts??[]){const old=catalogMap.get(r.operationId);if(old&&canonical(old)!==canonical(r))return fail('SC_TRANSFER_RECEIPT_CONFLICT');catalogMap.set(r.operationId,r);}
 const catalogReceipts=[...catalogMap.values()].sort((x,y)=>x.operationId<y.operationId?-1:x.operationId>y.operationId?1:0);
 if(catalogReceipts.some(r=>receiptMap.has(r.operationId)))return fail('SC_TRANSFER_RECEIPT_CONFLICT');
 const costMap=new Map((a.costReceipts??[]).map(r=>[r.operationId,r]));
 for(const r of b.costReceipts??[]){const old=costMap.get(r.operationId);if(old&&canonical(old)!==canonical(r))return fail('SC_TRANSFER_RECEIPT_CONFLICT');costMap.set(r.operationId,r);}
 const costReceipts=[...costMap.values()].sort((x,y)=>x.operationId<y.operationId?-1:x.operationId>y.operationId?1:0);
 if(costReceipts.some(r=>receiptMap.has(r.operationId)||catalogMap.has(r.operationId)))return fail('SC_TRANSFER_RECEIPT_CONFLICT');
 const projectMap=new Map((a.projectReceipts??[]).map(r=>[r.operationId,r]));
 for(const r of b.projectReceipts??[]){const old=projectMap.get(r.operationId);if(old&&canonical(old)!==canonical(r))return fail('SC_TRANSFER_RECEIPT_CONFLICT');projectMap.set(r.operationId,r);}
 const projectReceipts=[...projectMap.values()].sort((x,y)=>x.operationId<y.operationId?-1:x.operationId>y.operationId?1:0);
 if(projectReceipts.some(r=>receiptMap.has(r.operationId)||catalogMap.has(r.operationId)||costMap.has(r.operationId)))return fail('SC_TRANSFER_RECEIPT_CONFLICT');
 return parseSimulationRegistry({schema:1,revision:simulations.reduce((n,s)=>n+s.revision+s.versions.length,0)+quoteReceipts.length+catalogReceipts.length+costReceipts.length+projectReceipts.length,simulations,...(quoteReceipts.length?{quoteReceipts}:{}),...(catalogReceipts.length?{catalogReceipts}:{}),...(costReceipts.length?{costReceipts}:{}),...(projectReceipts.length?{projectReceipts}:{})});
}

// Random UUIDs may begin with a digit; domain identifiers must begin with a letter.
export function simulationIdFromUuid(uuid:unknown):string{
 if(typeof uuid!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(uuid))return fail('SC_UUID');
 return identifier('sc_'+uuid.toLowerCase());
}
