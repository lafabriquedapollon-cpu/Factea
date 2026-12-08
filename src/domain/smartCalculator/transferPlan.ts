// SC-L10B stage 1. Read-only projection and exact quote preview. No database or network writes.
import {record,identifier,description,list,fail} from './inputs.ts';
import {canonical,readCanonical} from './models.ts';
import {parseSimulationRegistry,costRateId,projectId} from './registry.ts';
import {validDate} from '../documents.ts';
import type {CostRate} from '../costHistory.ts';
import {explainBusiness} from './scenarios.ts';
import {fromDecimal,mul,div,add,rational,quantize} from './exact.ts';
import {safeCalculatedTotals,safeMoneyCents} from '../finance.ts';
const normalize=(value:string)=>{
 const [w,f='']=value.trim().replace(',','.').split('.'),fraction=f.replace(/0+$/,'');
 const s=BigInt(w).toString()+(fraction?'.'+fraction:'');fromDecimal(s);return s;
};
function legacyNumber(value:string){
 const q=fromDecimal(value),n=Number(value);
 if(!Number.isFinite(n)||String(n)!==value||q.n<0n)return fail('SC_TRANSFER_PRECISION');
 return n;
}
export function projectValidatedSimulation(input:unknown,idInput:unknown,revision:unknown){
 const r=parseSimulationRegistry(input),id=identifier(idInput),s=r.simulations.find(x=>x.id===id);
 if(!s||s.revision!==revision)return fail('SC_TRANSFER_STALE');
 const version=s.versions.find(v=>v.revision===revision);if(!version)return fail('SC_TRANSFER_UNVALIDATED');
 const d=version.draft,wrapper=record(readCanonical(version.wire),['schema','kind','input','output']),scenarios=record(wrapper.input,['schema','central','favorable','adverse']);
 const central=explainBusiness(scenarios.central),t=central.totals;
 if(t.currency!=='MAD'||t.scale!==2)return fail('SC_TRANSFER_CURRENCY');
 const lines=d.kind==='IMPORT_DISTRIBUTION'?
  [{sourceLine:'LOT',unit:'kg',quantity:normalize(d.values.qtyOut),unitPriceHT:normalize(d.price)}]:
  [{sourceLine:'A',unit:'Pièce',quantity:normalize(d.values.qtyA),unitPriceHT:normalize(d.price)},{sourceLine:'B',unit:'Pièce',quantity:normalize(d.values.qtyB),unitPriceHT:normalize(d.values.priceB)}];
 const projected=lines.map(l=>({...l,netMinor:quantize(mul(fromDecimal(l.quantity),fromDecimal(l.unitPriceHT)),2,'HALF_AWAY').toString()}));
 if(projected.reduce((sum,l)=>sum+BigInt(l.netMinor),0n)!==BigInt(t.revenueMinor))return fail('SC_TRANSFER_REVENUE');
 return {schema:1,source:{id,revision:version.revision,reviewedAt:version.reviewedAt,wire:version.wire},kind:d.kind,currency:'MAD',scope:central.scope,lines:projected,totals:t,saleVat:'REQUIRES_EXPLICIT_REVIEW',execution:'DISABLED'} as const;
}
export function planQuoteTransfer(registry:unknown,id:unknown,revision:unknown,input:unknown){
 const p=projectValidatedSimulation(registry,id,revision),q=record(input,['operationId','clientId','clientName','object','lines']),operationId=identifier(q.operationId),clientId=description(q.clientId),clientName=description(q.clientName),object=description(q.object);
 const mapped=list(q.lines,2);if(mapped.length!==p.lines.length)return fail('SC_TRANSFER_MAPPING');
 const lines=p.lines.map((line,i)=>{
  const m=record(mapped[i],['sourceLine','designation','vatPercent']);if(m.sourceLine!==line.sourceLine)return fail('SC_TRANSFER_MAPPING');
  const designation=description(m.designation);
  if(typeof m.vatPercent!=='string')return fail('SC_TRANSFER_VAT');
  const rate=fromDecimal(m.vatPercent);if(rate.n<0n||rate.n>100n*rate.d)return fail('SC_TRANSFER_VAT');
  const vatPercent=m.vatPercent;
  legacyNumber(vatPercent);
  return {...line,designation,vatPercent};
 });
 const legacyLines=lines.map(l=>({quantity:legacyNumber(l.quantity),unitPriceHT:legacyNumber(l.unitPriceHT),vatRate:legacyNumber(l.vatPercent),discountPercent:0}));
 const totals=safeCalculatedTotals({lines:legacyLines,globalDiscountPercent:0});
 const vat=quantize(lines.reduce((sum,l)=>add(sum,div(mul(mul(fromDecimal(l.quantity),fromDecimal(l.unitPriceHT)),fromDecimal(l.vatPercent)),rational(100n))),rational(0n)),2,'HALF_AWAY');
 const ht=BigInt(p.totals.revenueMinor);
 if(BigInt(safeMoneyCents(totals.totalHT))!==ht||BigInt(safeMoneyCents(totals.totalVAT))!==vat||BigInt(safeMoneyCents(totals.totalTTC))!==ht+vat)return fail('SC_TRANSFER_LEGACY_ROUNDING');
 const plan={schema:1,kind:'CREATE_QUOTE_DRAFT',operationId,source:p.source,target:{clientId,clientName,object},lines,totals:{htMinor:ht.toString(),vatMinor:vat.toString(),ttcMinor:(ht+vat).toString()},vatScope:'MANUAL_SALE_VAT_NOT_CERTIFIED',status:'PREVIEW_ONLY',execution:'DISABLED'} as const;
 // Canonical plan contains exact validated source bytes and destination values. No caller-supplied result is trusted.
 canonical(plan);return plan;
}
export function confirmQuotePreview(registry:unknown,id:unknown,revision:unknown,request:unknown,reviewed:unknown,acknowledged:unknown){
 if(acknowledged!==true)return fail('SC_TRANSFER_REVIEW');
 const expected=planQuoteTransfer(registry,id,revision,request);
 if(canonical(expected)!==canonical(reviewed))return fail('SC_TRANSFER_STALE');
 return expected; // still no write authority; target CAS and durable receipt remain separate.
}

// Catalogue: one explicitly mapped sellable line, not a stock receipt or an economic cost.
export function planCatalogTransfer(registry:unknown,id:unknown,revision:unknown,input:unknown){
 const p=projectValidatedSimulation(registry,id,revision),q=record(input,['operationId','sourceLine','designation','vatPercent']);
 const operationId=identifier(q.operationId),designation=description(q.designation),line=p.lines.find(l=>l.sourceLine===q.sourceLine);
 if(!line)return fail('SC_TRANSFER_MAPPING');
 if(typeof q.vatPercent!=='string')return fail('SC_TRANSFER_VAT');
 const rate=fromDecimal(q.vatPercent);
 if(rate.n<0n||rate.n>100n*rate.d)return fail('SC_TRANSFER_VAT');
 const vatRate=legacyNumber(q.vatPercent),lastUnitPriceHT=legacyNumber(line.unitPriceHT);
 safeMoneyCents(lastUnitPriceHT);
 // Preserve decimal price as text in the review; only the existing catalogue boundary uses Number.
 const plan={schema:1,kind:'CREATE_CATALOG_ITEM',operationId,source:p.source,sourceLine:line.sourceLine,
  item:{id:'sc-item-'+operationId,designation,unit:line.unit,unitPriceHT:line.unitPriceHT,vatPercent:q.vatPercent},
  target:'NEW_ITEM_ONLY',stock:'UNCHANGED',costHistory:'UNCHANGED',vatScope:'MANUAL_SALE_VAT_NOT_CERTIFIED',status:'PREVIEW_ONLY',execution:'DISABLED'} as const;
 // The two number conversions above are deliberately checked even though the plan is decimal text.
 if(!Number.isFinite(vatRate)||!Number.isFinite(lastUnitPriceHT))return fail('SC_TRANSFER_PRECISION');
 canonical(plan);return plan;
}
export function confirmCatalogPreview(registry:unknown,id:unknown,revision:unknown,request:unknown,reviewed:unknown,acknowledged:unknown){
 if(acknowledged!==true)return fail('SC_TRANSFER_REVIEW');
 const expected=planCatalogTransfer(registry,id,revision,request);
 if(canonical(expected)!==canonical(reviewed))return fail('SC_TRANSFER_STALE');
 return expected;
}

// R20: only a single-output import lot has an unambiguous fully loaded unit cost.
// DQE direct costs do not establish allocation of indirect costs or contingency.
export function planCostTransfer(registry:unknown,id:unknown,revision:unknown,input:unknown){
 const p=projectValidatedSimulation(registry,id,revision),q=record(input,['operationId','articleId','effectiveDate']);
 const operationId=identifier(q.operationId),articleId=description(q.articleId),effectiveDate=q.effectiveDate;
 if(typeof effectiveDate!=='string'||!validDate(effectiveDate))return fail('SC_TRANSFER_DATE');
 if(p.kind!=='IMPORT_DISTRIBUTION'||p.lines.length!==1)return fail('SC_TRANSFER_COST_SCOPE');
 const line=p.lines[0],quantity=fromDecimal(line.quantity),total=BigInt(p.totals.costMinor);
 if(quantity.n<=0n||total<0n)return fail('SC_TRANSFER_COST_SCOPE');
 const exact=div(rational(total),quantity);
 // R20 stores integer unit cents. Never silently round a nonrepresentable rate.
 if(exact.d!==1n||exact.n>BigInt(Number.MAX_SAFE_INTEGER))return fail('SC_TRANSFER_COST_PRECISION');
 const rate:Omit<CostRate,'recordedAt'>={id:costRateId(operationId),articleId,unit:line.unit,kind:'PRODUCT',effectiveDate,unitCostCents:Number(exact.n),certainty:'ESTIMATED',source:'SC '+p.source.id+' rev '+p.source.revision+' / import lot economic cost (simulation)'};
 const plan={schema:1,kind:'ADD_ESTIMATED_COST_RATE',operationId,source:p.source,sourceLine:'LOT',quantity:line.quantity,totalCostMinor:total.toString(),rate,costScope:'FULL_ECONOMIC_COST_NOT_STOCK_VALUATION',stock:'UNCHANGED',documents:'UNCHANGED',status:'PREVIEW_ONLY',execution:'DISABLED'} as const;
 canonical(plan);return plan;
}
export function confirmCostPreview(registry:unknown,id:unknown,revision:unknown,request:unknown,reviewed:unknown,acknowledged:unknown){
 if(acknowledged!==true)return fail('SC_TRANSFER_REVIEW');
 const expected=planCostTransfer(registry,id,revision,request);
 if(canonical(expected)!==canonical(reviewed))return fail('SC_TRANSFER_STALE');
 return expected;
}

// Project creation is metadata only, never a booked budget or a document link.
export function planProjectTransfer(registry:unknown,id:unknown,revision:unknown,input:unknown){
 const p=projectValidatedSimulation(registry,id,revision),q=record(input,['operationId','clientId','clientName','title','description']);
 const operationId=identifier(q.operationId),clientId=description(q.clientId),clientName=description(q.clientName),title=description(q.title),note=description(q.description);
 if(title.length>160||clientId.length>200)return fail('SC_TRANSFER_PROJECT_FIELDS');
 const project={id:projectId(operationId),clientId,title,description:note};
 const plan={schema:1,kind:'CREATE_PROJECT',operationId,source:p.source,simulationKind:p.kind,clientName,project,estimates:p.totals,estimateScope:'CONTEXT_ONLY_NOT_PROJECT_ACCOUNTING',target:'NEW_PROJECT_ONLY',documents:'UNCHANGED',stock:'UNCHANGED',costHistory:'UNCHANGED',status:'PREVIEW_ONLY',execution:'DISABLED'} as const;
 canonical(plan);return plan;
}
export function confirmProjectPreview(registry:unknown,id:unknown,revision:unknown,request:unknown,reviewed:unknown,acknowledged:unknown){
 if(acknowledged!==true)return fail('SC_TRANSFER_REVIEW');
 const expected=planProjectTransfer(registry,id,revision,request);
 if(canonical(expected)!==canonical(reviewed))return fail('SC_TRANSFER_STALE');
 return expected;
}
