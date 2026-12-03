// Isolated planning prototype. No invoice mutation, fiscal issuance, or persistence.
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T12:00:00Z'))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;
export function planDateCorrection(source,request,today){
 if(!source||source.type!=='FACTURE'||!['FINALIZED','PAID'].includes(source.status)||typeof source.id!=='string'||!source.id||typeof source.number!=='string'||!source.number.trim()||!validDate(source.date)||!Array.isArray(source.payments))throw Error('Facture finalisée requise');
 if(!validDate(today)||!request||typeof request!=='object'||Object.keys(request).sort().join(',')!=='confirmed,date,reason,reference')throw Error('Demande invalide');
 if(!validDate(request.date)||request.date>today||request.date===source.date)throw Error('Date réelle différente et non future requise');
 if(request.confirmed!==true||typeof request.reason!=='string'||request.reason.trim().length<10||request.reason.length>500||typeof request.reference!=='string'||!request.reference.trim()||request.reference.length>160)throw Error('Motif, référence de preuve et confirmation requis');
 if(typeof source.finalizedAt!=='string'||!Number.isFinite(Date.parse(source.finalizedAt))||typeof source.updatedAt!=='string'||!Number.isFinite(Date.parse(source.updatedAt)))throw Error('Historique incomplet');
 const impacts=[];
 if(source.date.slice(0,4)!==request.date.slice(0,4))impacts.push('EXERCICE_ET_NUMEROTATION');
 if(source.date.slice(0,7)!==request.date.slice(0,7))impacts.push('PERIODE_ET_TVA_A_VERIFIER');
 if(source.dueDate&&(!validDate(source.dueDate)||source.dueDate<request.date))impacts.push('ECHEANCE_INCOHERENTE');
 if(source.payments.length||source.status==='PAID')impacts.push('ENCAISSEMENTS_A_REGULARISER');
 if(source.payments.some(p=>!validDate(p?.date)||p.date<request.date))impacts.push('CHRONOLOGIE_PAIEMENTS_INCOHERENTE');
 return {kind:'DATE_CORRECTION_REVIEW',status:'REVIEW_REQUIRED',sourceId:source.id,sourceNumber:source.number,originalDate:source.date,sourceFinalizedAt:source.finalizedAt,sourceUpdatedAt:source.updatedAt,proposedOperationDate:request.date,requestedOn:today,reason:request.reason.trim(),evidenceReference:request.reference.trim(),impacts,sourceSnapshot:structuredClone(source),canIssue:false,canExportFiscal:false,canWriteAccounting:false};
}
