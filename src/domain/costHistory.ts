import {validDate} from './documents.ts';
import {parseCostCoverage} from './profitability.ts';
import type {CostCoverage,CostCertainty} from './profitability.ts';
import type {CatalogItem,CommercialDocument} from './types.ts';

export type CostRate={id:string;articleId:string;unit:string;kind:'PRODUCT'|'SERVICE';effectiveDate:string;recordedAt:string;unitCostCents:number;certainty:CostCertainty;source:string};
export type LineCost={lineId:string;quantity:number;unit:string;source:{kind:'RATE';rateId:string;certainty:CostCertainty}|{kind:'MANUAL';certainty:CostCertainty;totalCents:number;note:string};totalCents:number};
export type CostSnapshot={id:string;documentId:string;recordedAt:string;reason:string;reviewedComplete:boolean;lines:LineCost[]};
export type CostHistory={version:1;revision:number;rates:CostRate[];snapshots:CostSnapshot[]};
export type CostRefs={catalog:readonly Pick<CatalogItem,'id'|'unit'>[];documents:readonly Pick<CommercialDocument,'id'|'type'|'status'|'date'|'lines'>[]};
type LineChoice={lineId:string;source:LineCost['source']};
export type CostCommand={kind:'ADD_RATE';rate:Omit<CostRate,'recordedAt'>}|{kind:'SNAPSHOT';id:string;documentId:string;reason:string;reviewedComplete:boolean;lines:LineChoice[]};
const fail=(message:string):never=>{throw Error(message)};
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const keys=(x:Record<string,unknown>,k:readonly string[])=>Object.keys(x).length===k.length&&k.every(a=>Object.hasOwn(x,a));
const bounded=(x:unknown,max:number):x is string=>typeof x==='string'&&x.length>0&&x.length<=max&&x===x.trim()&&!/[\u0000-\u001f\u007f]/.test(x);
const id=(x:unknown):x is string=>bounded(x,200);
const money=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
const certainty=(x:unknown):x is CostCertainty=>x==='CONFIRMED'||x==='ESTIMATED';
const stamp=(x:unknown):x is string=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const date=(x:unknown):x is string=>typeof x==='string'&&validDate(x);
const safe=(x:bigint):number=>{if(x<0n||x>BigInt(Number.MAX_SAFE_INTEGER))return fail('Coût hors limite sûre.');return Number(x)};
const quantity=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>0;
export const emptyCostHistory=():CostHistory=>({version:1,revision:0,rates:[],snapshots:[]});
/** Exact decimal representation of the commercial quantity, no silent rounding. Up to 6
 * decimal places for unit costing; explicit manual total remains available otherwise. */
export function extendedCostCents(unitCostCents:number,q:number):number{
 if(!money(unitCostCents)||!quantity(q))return fail('Quantité ou coût invalide.');
 const s=q.toString();if(!/^\d+(?:\.\d{1,6})?$/.test(s))return fail('Quantité non compatible avec le coût unitaire : saisir un coût total.');
 const [whole,frac='']=s.split('.'),den=10n**BigInt(frac.length),num=BigInt(whole)*den+BigInt(frac||'0');
 return safe((2n*BigInt(unitCostCents)*num+den)/(2n*den));
}
function readRate(raw:unknown):CostRate{
 if(!object(raw)||!keys(raw,['id','articleId','unit','kind','effectiveDate','recordedAt','unitCostCents','certainty','source'])||!id(raw.id)||!id(raw.articleId)||!bounded(raw.unit,100)||(raw.kind!=='PRODUCT'&&raw.kind!=='SERVICE')||!date(raw.effectiveDate)||!stamp(raw.recordedAt)||raw.effectiveDate>raw.recordedAt.slice(0,10)||!money(raw.unitCostCents)||!certainty(raw.certainty)||!bounded(raw.source,500))return fail('Version de coût invalide.');
 return {id:raw.id,articleId:raw.articleId,unit:raw.unit,kind:raw.kind,effectiveDate:raw.effectiveDate,recordedAt:raw.recordedAt,unitCostCents:raw.unitCostCents,certainty:raw.certainty,source:raw.source};
}
function readSource(raw:unknown):LineCost['source']{
 if(!object(raw)||!certainty(raw.certainty))return fail('Origine de coût invalide.');
 if(raw.kind==='RATE'&&keys(raw,['kind','rateId','certainty'])&&id(raw.rateId))return {kind:'RATE',rateId:raw.rateId,certainty:raw.certainty};
 if(raw.kind==='MANUAL'&&keys(raw,['kind','certainty','totalCents','note'])&&money(raw.totalCents)&&bounded(raw.note,500))return {kind:'MANUAL',certainty:raw.certainty,totalCents:raw.totalCents,note:raw.note};
 return fail('Origine de coût invalide.');
}
function indexDocs(refs:CostRefs){
 const docs=new Map<string,CostRefs['documents'][number]>();
 for(const d of refs.documents){if(!id(d.id)||docs.has(d.id))return fail('Documents ambigus.');docs.set(d.id,d)}
 return docs;
}
function documentLines(doc:CostRefs['documents'][number]){
 if(!['FACTURE','DEVIS'].includes(doc.type)||!['FINALIZED','PAID','CANCELLED'].includes(doc.status)||!date(doc.date)||!Array.isArray(doc.lines)||!doc.lines.length)return fail('Document de coût incompatible.');
 const lines=new Map<string,CommercialDocument['lines'][number]>();
 for(const l of doc.lines){if(!id(l.id)||lines.has(l.id)||!quantity(l.quantity)||typeof l.unit!=='string'||l.unit.length>100)return fail('Lignes de document ambiguës.');lines.set(l.id,l)}
 return lines;
}
function deriveLine(line:CommercialDocument['lines'][number],source:LineCost['source'],rates:Map<string,CostRate>,docDate:string,recordedAt:string):LineCost{
 let totalCents:number;
 if(source.kind==='RATE'){
  const r=rates.get(source.rateId);
  if(!r||r.unit!==line.unit||r.effectiveDate>docDate||r.recordedAt>recordedAt)return fail('Version de coût incompatible avec la ligne ou la date.');
  if(source.certainty==='CONFIRMED'&&r.certainty!=='CONFIRMED')return fail('Une estimation catalogue ne peut pas être confirmée automatiquement.');
  totalCents=extendedCostCents(r.unitCostCents,line.quantity);
 }else totalCents=source.totalCents;
 return {lineId:line.id,quantity:line.quantity,unit:line.unit,source,totalCents};
}
function parseSnapshot(raw:unknown,docs:ReturnType<typeof indexDocs>,rates:Map<string,CostRate>):CostSnapshot{
 if(!object(raw)||!keys(raw,['id','documentId','recordedAt','reason','reviewedComplete','lines'])||!id(raw.id)||!id(raw.documentId)||!stamp(raw.recordedAt)||!bounded(raw.reason,500)||typeof raw.reviewedComplete!=='boolean'||!Array.isArray(raw.lines))return fail('Instantané de coûts invalide.');
 const doc=docs.get(raw.documentId);if(!doc||doc.date>raw.recordedAt.slice(0,10))return fail('Document de coût absent ou futur.');
 const refs=documentLines(doc),seen=new Set<string>(),lines:LineCost[]=[];
 for(const l of raw.lines){
  if(!object(l)||!keys(l,['lineId','quantity','unit','source','totalCents'])||!id(l.lineId)||seen.has(l.lineId))return fail('Ligne de coût invalide ou dupliquée.');
  const actual=refs.get(l.lineId);if(!actual||actual.quantity!==l.quantity||actual.unit!==l.unit)return fail('Instantané incompatible avec le document.');
  const next=deriveLine(actual,readSource(l.source),rates,doc.date,raw.recordedAt);
  if(next.totalCents!==l.totalCents)return fail('Total de coût altéré.');
  seen.add(l.lineId);lines.push(next);
 }
 if(raw.reviewedComplete&&seen.size!==refs.size)return fail('Coûts incomplets.');
 return {id:raw.id,documentId:raw.documentId,recordedAt:raw.recordedAt,reason:raw.reason,reviewedComplete:raw.reviewedComplete,lines};
}
export function parseCostHistory(raw:unknown,refs:CostRefs):CostHistory{
 if(!object(raw)||!keys(raw,['version','revision','rates','snapshots'])||raw.version!==1||!Array.isArray(raw.rates)||!Array.isArray(raw.snapshots)||raw.rates.length+raw.snapshots.length>50000||raw.revision!==raw.rates.length+raw.snapshots.length)return fail('Historique de coûts invalide.');
 const docs=indexDocs(refs),rates:CostRate[]=[],snapshots:CostSnapshot[]=[],ids=new Set<string>(),byRate=new Map<string,CostRate>(),last=new Map<string,string>();
 for(const item of raw.rates){const r=readRate(item);if(ids.has(r.id))return fail('Version dupliquée.');ids.add(r.id);rates.push(r);byRate.set(r.id,r)}
 for(const item of raw.snapshots){const s=parseSnapshot(item,docs,byRate);if(ids.has(s.id)||s.recordedAt<(last.get(s.documentId)??''))return fail('Instantané dupliqué ou hors ordre.');ids.add(s.id);last.set(s.documentId,s.recordedAt);snapshots.push(s)}
 return {version:1,revision:rates.length+snapshots.length,rates,snapshots};
}
export function applyCostCommand(input:unknown,expected:number,command:CostCommand,refs:CostRefs,now:string):CostHistory{
 const h=parseCostHistory(input===undefined?emptyCostHistory():input,refs);
 if(h.revision!==expected)return fail('Coûts modifiés : actualisez.');
 if(!stamp(now)||!object(command))return fail('Commande de coût invalide.');
 if(command.kind==='ADD_RATE'&&keys(command,['kind','rate'])){
  const r=readRate({...command.rate,recordedAt:now});const items=refs.catalog.filter(a=>a.id===r.articleId);
  if(items.length!==1||items[0].unit!==r.unit)return fail('Fiche catalogue ou unité incompatible.');
  return parseCostHistory({...h,revision:h.revision+1,rates:[...h.rates,r]},refs);
 }
 if(command.kind==='SNAPSHOT'&&keys(command,['kind','id','documentId','reason','reviewedComplete','lines'])){
  const doc=indexDocs(refs).get(command.documentId);if(!doc||doc.status==='CANCELLED'||doc.status==='DRAFT'||doc.date>now.slice(0,10)||!Array.isArray(command.lines))return fail('Document non admissible.');
  const lines=documentLines(doc),rates=new Map(h.rates.map(r=>[r.id,r]));
  const selected=command.lines.map(c=>{if(!object(c)||!keys(c,['lineId','source'])||!id(c.lineId))return fail('Choix de ligne invalide.');const l=lines.get(c.lineId);if(!l)return fail('Ligne absente.');return deriveLine(l,readSource(c.source),rates,doc.date,now)});
  const snapshot={id:command.id,documentId:command.documentId,recordedAt:now,reason:command.reason,reviewedComplete:command.reviewedComplete,lines:selected};
  return parseCostHistory({...h,revision:h.revision+1,snapshots:[...h.snapshots,snapshot]},refs);
 }
 return fail('Commande de coût invalide.');
}
export function latestCostSnapshot(h:CostHistory,documentId:string):CostSnapshot|undefined{return h.snapshots.filter(s=>s.documentId===documentId).at(-1)}
/** Coverage of line costing only. Additional direct expenses in C/D require separate review. */
export function lineCostCoverage(s:CostSnapshot|undefined):CostCoverage{
 if(!s||!s.lines.length)return{state:'UNKNOWN'};
 let confirmed=0n,estimated=0n,hasEstimates=false;
 for(const l of s.lines){if(!money(l.totalCents)||!certainty(l.source.certainty))return fail('Coût de ligne invalide.');if(l.source.certainty==='ESTIMATED'){estimated+=BigInt(l.totalCents);hasEstimates=true}else confirmed+=BigInt(l.totalCents)}
 return parseCostCoverage({state:s.reviewedComplete?'COMPLETE':'PARTIAL',confirmedCents:safe(confirmed),estimatedCents:safe(estimated),hasEstimates});
}
