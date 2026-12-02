import type {CommercialDocument,Company,ProformaTerms,ProformaAdvance} from './types.ts';
import {DOCUMENT_TYPES} from './types.ts';
import {safeCalculatedTotals,safeMoneyCents} from './finance.ts';
export const PROFORMA_LIMITS={remark:2000,delay:200,validity:200} as const;
const own=(x:object,k:string)=>Object.prototype.hasOwnProperty.call(x,k);
const record=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const safeInt=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
export function validateProformaTerms(d:Pick<CommercialDocument,'type'|'lines'|'globalDiscountPercent'|'proformaTerms'>):void{
 const raw:unknown=d.proformaTerms;if(raw===undefined)return;
 if(d.type!=='PROFORMA'||!record(raw)||Object.keys(raw).some(k=>!['remark','delay','validity','advance'].includes(k)))throw Error('Conditions proforma invalides');
 for(const [key,max] of Object.entries(PROFORMA_LIMITS)){if(own(raw,key)&&(typeof raw[key]!=='string'||(raw[key] as string).length>max))throw Error('Conditions proforma invalides : '+key)}
 if(own(raw,'advance')){const a=raw.advance;if(!record(a)||Object.keys(a).length!==2||!own(a,'kind')||!own(a,'value')||!safeInt(a.value)||(a.kind!=='FIXED'&&a.kind!=='PERCENT'))throw Error('Avance invalide');const total=safeMoneyCents(safeCalculatedTotals(d).totalTTC);if(a.value>(a.kind==='FIXED'?total:10000))throw Error('Avance supérieure au plafond')}
}
/** Requested amount only. BigInt avoids overflow and rounds half a cent upwards. */
export function proformaAdvanceSummary(d:Pick<CommercialDocument,'type'|'lines'|'globalDiscountPercent'|'proformaTerms'>){
 if(d.type!=='PROFORMA')throw Error('Document non proforma');validateProformaTerms(d);
 const totalCents=safeMoneyCents(safeCalculatedTotals(d).totalTTC),a=d.proformaTerms?.advance;
 if(!a)return {totalCents,advanceCents:null,remainingCents:null};
 const advanceCents=a.kind==='FIXED'?a.value:Number((BigInt(totalCents)*BigInt(a.value)+5000n)/10000n);
 return {totalCents,advanceCents,remainingCents:totalCents-advanceCents};
}
export type ProformaCompany=Company&{numberingPrefixes:Company['numberingPrefixes']&{PROFORMA:string};numberingBaseline:{year:number;lastUsed:Company['numberingBaseline']['lastUsed']&{PROFORMA:number}}};
/** Immutable extension of the existing settings. Preserve every historical value.
 * Reserved prefixes can include prefixes of existing documents, even if no longer configured.
 * Reject incomplete or malformed existing PF configuration rather than reset it. */
export function withProformaNumbering(c:Company,reserved:readonly string[]=[]):ProformaCompany{
 const p=c.numberingPrefixes,b=c.numberingBaseline;
 if(!record(p)||!record(b)||!record(b.lastUsed)||!Number.isInteger(b.year)||b.year<2000||b.year>9999)throw Error('Numérotation historique invalide');
 const used=new Set<string>();
 for(const t of DOCUMENT_TYPES){const v=p[t],n=b.lastUsed[t];if(typeof v!=='string'||!v.trim()||!safeInt(n))throw Error('Numérotation historique invalide');const k=v.trim().toUpperCase();if(used.has(k))throw Error('Préfixes invalides');used.add(k)}
 const hasPrefix=own(p,'PROFORMA'),hasCounter=own(b.lastUsed,'PROFORMA');
 if(hasPrefix!==hasCounter)throw Error('Numérotation proforma incomplète');
 let prefix=p.PROFORMA,last=b.lastUsed.PROFORMA;
 if(hasPrefix){if(typeof prefix!=='string'||!prefix.trim()||used.has(prefix.trim().toUpperCase())||!safeInt(last))throw Error('Numérotation proforma invalide')}
 else{for(const v of reserved){if(typeof v!=='string')throw Error('Préfixe historique invalide');used.add(v.trim().toUpperCase())}prefix='PF';let n=2;while(used.has(prefix))prefix='PF'+n++;last=0}
 return {...c,numberingPrefixes:{...p,PROFORMA:prefix!},numberingBaseline:{...b,lastUsed:{...b.lastUsed,PROFORMA:last!}}};
}
/** Storage/UI exposure remains closed until PF2-B, including generic document writes. */
export function assertLegacyDocumentWrite(d:Pick<CommercialDocument,'type'|'proformaTerms'>):void{
 if(d.type==='PROFORMA'||d.proformaTerms!==undefined)throw Error('Proforma : persistance non activée');
}

/** Metadata detection uses own keys so null/undefined placeholders cannot smuggle a new schema. */
export function hasProformaNumbering(c:Company):boolean{return !!((record(c?.numberingPrefixes)&&own(c.numberingPrefixes,'PROFORMA'))||(record(c?.numberingBaseline?.lastUsed)&&own(c.numberingBaseline.lastUsed,'PROFORMA'))||(record(c?.shareMessageTemplates)&&own(c.shareMessageTemplates,'PROFORMA')))}
export function assertLegacyCompanyWrite(c:Company):void{if(hasProformaNumbering(c))throw Error('Proforma : persistance non activée')}

/** Historical non-PF prefixes, including cancelled documents. */
export function historicalPrefixes(docs:readonly CommercialDocument[]):string[]{
 return docs.filter(d=>d.type!=='PROFORMA'&&d.status!=='DRAFT').map(d=>d.number.replace(/-\d{4}-\d+$/,''));
}
/** Storage accepts incomplete draft lines but never financial claims on a proforma. */
export function assertProformaDocumentWrite(d:CommercialDocument):void{
 validateProformaTerms(d);
 if(d.type==='PROFORMA'&&(d.status==='PAID'||d.payments.length||d.paidAt||d.dueDate||d.paymentMethod!=='UNSPECIFIED'))throw Error('Une proforma ne constitue pas un encaissement');
}
/** Legacy settings may be extended, but existing PF numbering cannot disappear or change silently. */
export function proformaCompany(c:Company,docs:readonly CommercialDocument[],previous?:Company):ProformaCompany{
 if(previous?.numberingPrefixes.PROFORMA!==undefined&&!hasProformaNumbering(c)){
  c={...c,numberingPrefixes:{...c.numberingPrefixes,PROFORMA:previous.numberingPrefixes.PROFORMA},numberingBaseline:{...c.numberingBaseline,lastUsed:{...c.numberingBaseline.lastUsed,PROFORMA:c.numberingBaseline.year===previous.numberingBaseline.year?previous.numberingBaseline.lastUsed.PROFORMA:0}}};
 }
 const next=withProformaNumbering(c,historicalPrefixes(docs));
 if(historicalPrefixes(docs).some(p=>p.trim().toUpperCase()===next.numberingPrefixes.PROFORMA.trim().toUpperCase()))throw Error('Préfixe proforma en conflit avec l’historique');
 return next;
}
