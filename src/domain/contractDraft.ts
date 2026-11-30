import {contractAgenda,readContractRegistry} from './contracts.ts';
import {occurrenceKey} from './contractSchedule.ts';
import {newDocument,localDate,validDate,validateDocument} from './documents.ts';
import type {Client,CommercialDocument} from './types.ts';
export type OccurrenceReservation={contractId:string;scheduledDate:string;documentId:string;preparedOn:string;key:string};
export type PrepareContractDraft={contractId:string;scheduledDate:string;confirmed:true};
const fail=(s:string):never=>{throw Error(s)};
function addDays(date:string,n:number){
 const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);
 const next=d.toISOString().slice(0,10);if(!validDate(next)||next<date)return fail('Échéance de règlement hors limite.');return next;
}
/** Pure candidate, not an atomic reservation. D2 must verify the immutable
 * occurrence history and all documents inside the same write transaction.
 * Never call finalize, consume counters, or modify stock/costs here. */
export function prepareContractDraft(registry:unknown,clients:readonly Client[],documents:readonly Pick<CommercialDocument,'id'>[],handledKeys:readonly string[],selection:PrepareContractDraft,now:Date,uuid:()=>string=()=>crypto.randomUUID()){
 if(!selection||Object.keys(selection).length!==3||selection.confirmed!==true||!Number.isFinite(now.getTime()))return fail('Confirmation explicite obligatoire.');
 const today=localDate(now),key=occurrenceKey(selection.contractId,selection.scheduledDate);
 if(selection.scheduledDate>today)return fail('Échéance future : préparation refusée.');
 if(handledKeys.includes(key))return fail('Échéance déjà traitée.');
 const page=contractAgenda(registry,{clients},selection.contractId,selection.scheduledDate,selection.scheduledDate,1);
 if(!page.enabled)return fail('Module contrats désactivé.');
 const occurrence=page.occurrences[0];if(!occurrence||occurrence.status!=='ACTIVE'||!occurrence.terms)return fail('Échéance non active ou inexistante.');
 // Resolve client from the same parsed registry rather than by name.
 const contract=readContractRegistry(registry,{clients}).contracts.find(c=>c.id===selection.contractId);
 const client=clients.find(c=>c.id===contract?.clientId);
 if(!client||!(client.company.trim()||client.name.trim()))return fail('Client contractuel absent ou invalide.');
 const terms=occurrence.terms,used=new Set(documents.map(d=>d.id));
 const fresh=()=>{const id=uuid();if(typeof id!=='string'||!id||id.length>200||id!==id.trim()||/[\u0000-\u001f\u007f]/.test(id)||used.has(id))return fail('Identifiant de brouillon dupliqué ou invalide.');used.add(id);return id};
 const draft=newDocument('FACTURE',0,'',now,fresh);
 draft.clientId=client.id;draft.client=client.company.trim()||client.name.trim();draft.clientAddress=client.address;draft.clientIce=client.ice;draft.clientIfNumber=client.ifNumber;draft.object=terms.object;draft.lines=terms.lines.map(l=>({...l,id:fresh()}));draft.globalDiscountPercent=terms.globalDiscountPercent;draft.dueDate=addDays(today,terms.paymentDelayDays);
 const errors=validateDocument(draft);if(errors.length)return fail(errors[0]);
 const reservation:OccurrenceReservation={contractId:selection.contractId,scheduledDate:selection.scheduledDate,documentId:draft.id,preparedOn:today,key};
 return {draft,reservation};
}
