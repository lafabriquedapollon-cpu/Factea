import type{CommercialDocument}from './types.ts';
import{commercialCycle}from './commercial.ts';
import{assertProformaDocumentWrite}from './proforma.ts';
const active=(d:CommercialDocument)=>d.status!=='CANCELLED';
const num=(d:CommercialDocument)=>d.number.trim().normalize('NFC').toUpperCase();
/** Only PF-connected cycles are stricter. Existing unrelated legacy reviewed conversions retain their semantics. */
export function assertProformaGraph(docs:readonly CommercialDocument[],previous?:readonly CommercialDocument[]):void{
 const pfs=docs.filter(d=>d.type==='PROFORMA');const oldPfs=previous?.filter(d=>d.type==='PROFORMA')??[];if(!pfs.length&&!oldPfs.length){for(const d of docs)if(d.proformaTerms!==undefined)assertProformaDocumentWrite(d);return}
 const byId=new Map(docs.map(d=>[d.id,d])),seen=new Set<string>();
 for(const d of docs)assertProformaDocumentWrite(d);
 for(const p of pfs){
  if(p.status!=='DRAFT'&&docs.some(d=>d.id!==p.id&&d.status!=='DRAFT'&&num(d)===num(p)))throw Error('Numéro proforma en conflit');
  if(p.sourceDocumentId&&byId.get(p.sourceDocumentId)?.type!=='DEVIS')throw Error('Origine proforma invalide');
  if(docs.some(d=>d.sourceDocumentId===p.id&&d.type!=='FACTURE'))throw Error('Conversion proforma invalide');
  if(seen.has(p.id))continue;
  const cycle=commercialCycle(docs,p.id);
  for(const d of cycle.documents)seen.add(d.id);
  if(cycle.issues.some(i=>['DUPLICATE_ID','MISSING_SOURCE','AMBIGUOUS_SOURCE','CLIENT_CONFLICT','CYCLE','UNUSUAL_LINK'].includes(i.code)))throw Error('Cycle proforma incohérent');
  const proformas=cycle.documents.filter(d=>d.type==='PROFORMA'&&active(d)),invoices=cycle.documents.filter(d=>d.type==='FACTURE'&&active(d));
  if(proformas.length>1||invoices.length>1)throw Error('Doublon dans le cycle proforma');
  if(previous&&invoices.length&&proformas.some(d=>!previous.some(old=>old.id===d.id))&&invoices.some(d=>previous.some(old=>old.id===d.id&&active(old))))throw Error('Une facture existe déjà dans ce cycle');
 }
 if(previous&&oldPfs.length){
  const linked=new Set<string>();
  for(const p of oldPfs)if(!linked.has(p.id))for(const d of commercialCycle(previous,p.id).documents)linked.add(d.id);
  for(const old of previous){
   if(!linked.has(old.id)&&old.type!=='PROFORMA')continue;
   const next=byId.get(old.id);
   if(next&&(next.type!==old.type||next.sourceDocumentId!==old.sourceDocumentId))throw Error('Lien proforma non modifiable');
   if(!next&&old.status!=='DRAFT')throw Error('Document définitif proforma non supprimable');if(!next&&docs.some(d=>d.sourceDocumentId===old.id))throw Error('Origine proforma non supprimable');
  }
 }
}
