import {calculate,lineGross,lineNet} from './finance.ts';
import {validDate} from './documents.ts';
import type {CommercialDocument} from './types.ts';

// Pure internal management calculation. Costs are explicit HT centimes, never inferred.
export type CostCertainty='CONFIRMED'|'ESTIMATED';
export type CostCoverage={state:'UNKNOWN'}|{state:'PARTIAL'|'COMPLETE';confirmedCents:number;estimatedCents:number;hasEstimates:boolean};
export type ProfitBasis='INVOICED'|'QUOTE';
export type ProfitRow={documentId:string;clientId:string;date:string;basis:ProfitBasis;revenueCents:number;cost:CostCoverage};
export type ProfitSummary={revenueCents:number;confirmedCostCents:number;estimatedCostCents:number;documentCount:number;completeCount:number;confirmedCount:number;unknownCount:number;partialCount:number;estimateCount:number;knownRevenueCents:number;projectedMarginCents:number|null;confirmedMarginCents:number|null;projectedRateBps:number|null;confirmedRateBps:number|null;projectedMarkupBps:number|null;confirmedMarkupBps:number|null};
const invalid=(message:string):never=>{throw Error(message)};
const id=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=200&&v.trim()===v;
const pct=(n:number)=>Number.isFinite(n)&&n>=0&&n<=100;
const money=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
const safe=(n:bigint):number=>{if(n>BigInt(Number.MAX_SAFE_INTEGER)||n< -BigInt(Number.MAX_SAFE_INTEGER))return invalid('Montant hors limite sûre.');return Number(n)};
const cents=(n:number):number=>{const c=Math.round(n*100);if(!Number.isFinite(n)||n<0||!money(c))return invalid('Montant HT invalide.');return c};
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:Record<string,unknown>,k:string[])=>Object.keys(x).length===k.length&&k.every(a=>Object.hasOwn(x,a));
export function parseCostCoverage(x:unknown):CostCoverage{
 if(!obj(x))return invalid('Couverture des coûts invalide.');
 if(x.state==='UNKNOWN'&&exact(x,['state']))return{state:'UNKNOWN'};
 if((x.state==='PARTIAL'||x.state==='COMPLETE')&&exact(x,['state','confirmedCents','estimatedCents','hasEstimates'])&&money(x.confirmedCents)&&money(x.estimatedCents)&&typeof x.hasEstimates==='boolean'&&(x.hasEstimates||x.estimatedCents===0)){
  safe(BigInt(x.confirmedCents)+BigInt(x.estimatedCents));
  return{state:x.state,confirmedCents:x.confirmedCents,estimatedCents:x.estimatedCents,hasEstimates:x.hasEstimates};
 }
 return invalid('Couverture des coûts invalide.');
}
// Symmetric half-away-from-zero rounding in basis points; denominator zero => undefined.
export function marginRateBps(marginCents:number,denominatorCents:number):number|null{
 if(!Number.isSafeInteger(marginCents)||!money(denominatorCents))return invalid('Ratio invalide.');
 if(denominatorCents===0)return null;
 const n=BigInt(marginCents)*10000n,d=BigInt(denominatorCents),a=n<0n?-n:n;
 const v=(a*2n+d)/(2n*d);return safe(n<0n?-v:v);
}
export function revenueHTCents(doc:Pick<CommercialDocument,'lines'|'globalDiscountPercent'>):number{
 if(!Array.isArray(doc.lines)||!doc.lines.length||!pct(doc.globalDiscountPercent))return invalid('Document HT invalide.');
 let total=0n;
 for(const l of doc.lines){
  if(!l||!Number.isFinite(l.quantity)||l.quantity<=0||!Number.isFinite(l.unitPriceHT)||l.unitPriceHT<0||!pct(l.discountPercent)||!pct(l.vatRate))return invalid('Ligne HT invalide.');
  cents(lineGross(l));total+=BigInt(cents(lineNet(l)));safe(total);
 }
 // Preserve commercial V2 rounding and global-discount order. No alternate revenue formula.
 return cents(calculate(doc).totalHT);
}
export function profitSummary(rows:readonly ProfitRow[],basis:ProfitBasis):ProfitSummary{
 if(basis!=='INVOICED'&&basis!=='QUOTE')return invalid('Base de rentabilité invalide.');
 const seen=new Set<string>();let revenue=0n,confirmed=0n,estimated=0n,knownRevenue=0n,completeCount=0,confirmedCount=0,unknownCount=0,partialCount=0,estimateCount=0;
 for(const r of rows){
  if(!r||!id(r.documentId)||seen.has(r.documentId)||r.basis!==basis||!money(r.revenueCents)||!validDate(r.date))return invalid('Ligne de rentabilité invalide ou dupliquée.');
  seen.add(r.documentId);revenue+=BigInt(r.revenueCents);
  const c=parseCostCoverage(r.cost);
  if(c.state==='UNKNOWN'){unknownCount++;continue}
  confirmed+=BigInt(c.confirmedCents);estimated+=BigInt(c.estimatedCents);
  if(c.hasEstimates)estimateCount++;
  if(c.state==='PARTIAL'){partialCount++;continue}
  completeCount++;knownRevenue+=BigInt(r.revenueCents);if(!c.hasEstimates)confirmedCount++;
 }
 const rc=safe(revenue),cc=safe(confirmed),ec=safe(estimated),tc=safe(confirmed+estimated),kr=safe(knownRevenue);
 const projected=rows.length>0&&completeCount===rows.length?safe(revenue-confirmed-estimated):null;
 const actual=rows.length>0&&confirmedCount===rows.length?safe(revenue-confirmed):null;
 return{revenueCents:rc,confirmedCostCents:cc,estimatedCostCents:ec,documentCount:rows.length,completeCount,confirmedCount,unknownCount,partialCount,estimateCount,knownRevenueCents:kr,projectedMarginCents:projected,confirmedMarginCents:actual,projectedRateBps:projected===null?null:marginRateBps(projected,rc),confirmedRateBps:actual===null?null:marginRateBps(actual,rc),projectedMarkupBps:projected===null?null:marginRateBps(projected,tc),confirmedMarkupBps:actual===null?null:marginRateBps(actual,cc)};
}
export type CostByDocument={documentId:string;coverage:CostCoverage};
export type ProfitReport={period:{from:string;to:string;today:string};invoices:ProfitRow[];quotes:ProfitRow[];invoiced:ProfitSummary;quoted:ProfitSummary;excluded:{drafts:number;cancelled:number;otherTypes:number;outsidePeriod:number;future:number}};
// Current status, by document date, not historical accounting reconstruction. Quote totals
// are separate commercial estimates; never add them to invoiced revenue (including conversions).
export function profitabilityReport(docs:readonly CommercialDocument[],costs:readonly CostByDocument[],today:string,from='0001-01-01',to=today):ProfitReport{
 if(!validDate(today)||!validDate(from)||!validDate(to)||from>to||to>today)return invalid('Période de rentabilité invalide.');
 const seen=new Set<string>(),numbers=new Set<string>(),byCost=new Map<string,CostCoverage>(),invoices:ProfitRow[]=[],quotes:ProfitRow[]=[];
 const excluded={drafts:0,cancelled:0,otherTypes:0,outsidePeriod:0,future:0};
 for(const d of docs){if(!d||!id(d.id)||seen.has(d.id))return invalid('Identifiant document invalide ou dupliqué.');seen.add(d.id)}
 for(const c of costs){if(!c||!id(c.documentId)||!seen.has(c.documentId)||byCost.has(c.documentId))return invalid('Coût sans document ou dupliqué.');byCost.set(c.documentId,parseCostCoverage(c.coverage))}
 for(const d of docs){
  if(!['FACTURE','DEVIS','BC','BL','PROFORMA'].includes(d.type)||!['DRAFT','FINALIZED','PAID','CANCELLED'].includes(d.status))return invalid('Type ou statut invalide.');
  if(d.type!=='FACTURE'&&d.type!=='DEVIS'){excluded.otherTypes++;continue}
  if(d.status==='DRAFT'){excluded.drafts++;continue}
  if(d.status==='CANCELLED'){excluded.cancelled++;continue}
  if(d.type==='DEVIS'&&d.status!=='FINALIZED')return invalid('Statut devis invalide.');
  if(!validDate(d.date)||typeof d.clientId!=='string'||typeof d.number!=='string'||!d.number.trim())return invalid('Document émis invalide.');
  const number=d.type+':'+d.number.trim().toUpperCase();if(numbers.has(number))return invalid('Numéro document dupliqué.');numbers.add(number);
  const revenueCents=revenueHTCents(d);
  if(d.date>today){excluded.future++;continue}
  if(d.date<from||d.date>to){excluded.outsidePeriod++;continue}
  const basis:ProfitBasis=d.type==='FACTURE'?'INVOICED':'QUOTE';
  const row={documentId:d.id,clientId:d.clientId,date:d.date,basis,revenueCents,cost:byCost.get(d.id)??{state:'UNKNOWN' as const}};
  (basis==='INVOICED'?invoices:quotes).push(row);
 }
 const order=(a:ProfitRow,b:ProfitRow)=>a.date<b.date?-1:a.date>b.date?1:a.documentId<b.documentId?-1:a.documentId>b.documentId?1:0;
 invoices.sort(order);quotes.sort(order);
 return{period:{from,to,today},invoices,quotes,invoiced:profitSummary(invoices,'INVOICED'),quoted:profitSummary(quotes,'QUOTE'),excluded};
}
