// Lab-only aggregation of independently reviewed source proposals.
// No automatic duplicate removal, no inferred source reference/client, no persistence.
// Inputs must come from trusted in-memory review; this is not an adversarial serialization boundary.
const norm=s=>String(s??'').normalize('NFKC').trim().replace(/\s+/g,' ').toUpperCase();
const cents=n=>{if(!Number.isFinite(n)||n<0||!Number.isSafeInteger(Math.round(n*100)))throw Error('unsafe money');return Math.round(n*100)};
const fields=['totalHT','totalVAT','totalTTC'];
const lineKeys=['designation','unit','quantity','unitPriceHT','vatRate','discountPercent'];
const fail=reason=>({status:'REVIEW_REQUIRED',accepted:false,reason});
export function combineReviewedSources(entries,confirmation,L){
 if(!Array.isArray(entries)||entries.length<2||entries.length>10)return fail('source count');
 const hashes=new Set(),refs=new Set(),lines=[],provenance=[],totals={totalHT:0,totalVAT:0,totalTTC:0};
 let client=null,identity=null;
 try{
 for(const entry of entries){
  const {sha256,reference,clientIdentity,currency,routed}=entry;
  const hash=String(sha256??'').toLowerCase(),ref=norm(reference),id=norm(clientIdentity),d=routed?.actual;
  if(!/^[0-9a-f]{64}$/.test(hash)||!ref||!id||currency!=='MAD')return fail('unconfirmed source identity/reference/currency');
  if(hashes.has(hash)||refs.has(ref))return fail('duplicate source hash/reference');hashes.add(hash);refs.add(ref);
  if(routed?.status!=='READY'||!routed.accepted||!d||d.type!=='DEVIS'||d.status!=='DRAFT'||d.number!==''||!Array.isArray(d.payments)||d.payments.length!==0||!Array.isArray(d.lines)||!d.lines.length)return fail('unreviewed source');
  if(!norm(d.client)||!norm(d.object)||!L.validDate(d.date))return fail('missing source metadata');
  if(client===null){client=d.client;identity=id}else if(norm(client)!==norm(d.client)||identity!==id)return fail('different client');
  // A single document-wide discount cannot in general preserve multiple source discounts.
  // Even the same nonzero rate can change per-document rounding. Block instead of flattening.
  if(d.globalDiscount!==0||cents(d.linesHT)!==cents(d.totalHT))return fail('global discount requires separate review');
  if(d.lines.some(l=>!norm(l.designation)||!norm(l.unit)||!Number.isFinite(l.quantity)||l.quantity<=0||!Number.isFinite(l.unitPriceHT)||l.unitPriceHT<0||!Number.isFinite(l.vatRate)||l.vatRate<0||l.vatRate>100||!Number.isFinite(l.discountPercent)||l.discountPercent<0||l.discountPercent>100))return fail('invalid source row');
  const calculated=L.safeCalculatedTotals({lines:d.lines,globalDiscountPercent:0});
  if(fields.some(k=>cents(calculated[k])!==cents(d[k])))return fail('source totals differ');
  for(const k of fields){totals[k]+=cents(d[k]);if(!Number.isSafeInteger(totals[k]))return fail('combined money overflow')}
  const start=lines.length;for(const l of d.lines)lines.push(Object.fromEntries(lineKeys.map(k=>[k,l[k]])));
  provenance.push({sha256:hash,reference:ref,clientIdentity:id,client:d.client,sourceObject:d.object,sourceDate:d.date,route:routed.route,sourceTotals:Object.fromEntries(fields.map(k=>[k,d[k]])),start,count:d.lines.length,taxProvenance:routed.provenance??null});
 }
 if(lines.length>500)return fail('too many rows');
 const calculated=L.safeCalculatedTotals({lines,globalDiscountPercent:0});
 if(fields.some(k=>cents(calculated[k])!==totals[k]))return fail('aggregate rounding mismatch');
 const snapshot=JSON.stringify({provenance,lines});
 if(!confirmation||confirmation.snapshot!==snapshot||confirmation.clientIdentity!==identity||confirmation.confirmed!==true||!norm(confirmation.object)||!L.validDate(confirmation.date))return{status:'CONFIRMATION_REQUIRED',accepted:false,snapshot,provenance,totals:calculated};
 const draft=L.newDocument('DEVIS',0);
 const actual={...draft,client,object:confirmation.object.trim(),date:confirmation.date,globalDiscountPercent:0,lines:lines.map(l=>({...l,id:crypto.randomUUID()}))};
 if(actual.type!=='DEVIS'||actual.status!=='DRAFT'||actual.number!==''||actual.payments.length!==0)return fail('draft invariant');
 return{status:'READY',accepted:true,actual,totals:calculated,provenance,snapshot};
 }catch(e){return fail('invalid financial data: '+String(e))}
}