// Lab-only guided review contract. All evidence/confirmations originate in a trusted
// local review session. Not a signature, durable audit log, authentication boundary,
// proof of what pixels say, or permission to bypass a contradictory original source.
const reject=reason=>({status:'REVIEW_REQUIRED',accepted:false,reason});
const text=s=>typeof s==='string'&&s.trim().length>0&&s.length<=500&&!/[\t|\r\n]/.test(s);
const number=(s,max)=>typeof s==='string'&&new RegExp('^(?:\\d+|\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+)(?:[.,]\\d{1,'+max+'})?$').test(s.trim());
const norm=s=>String(s??'').normalize('NFKC').trim().replace(/\s+/g,' ').toUpperCase();
const sourceFields=['buyer','seller','reference','sourceDate'];
const lineFields=['article','designation','unit','quantity','unitPriceHT','rowTotal'];
const validBox=b=>Array.isArray(b)&&b.length===4&&b.every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&b[0]<b[2]&&b[1]<b[3];
export function inspectGuidedReview(input,L){
 try{
  if(!input||!/^[a-f0-9]{64}$/.test(input.sha256)||!Array.isArray(input.rows)||input.rows.length<1||input.rows.length>30||!input.source||!input.totals)return reject('invalid source');
  const fields=[],add=(key,v,kind='SOURCE_TRANSCRIPTION')=>{
   if(!v||!text(v.value)||v.origin!==kind)throw Error('unresolved '+key);
   if(kind==='SOURCE_TRANSCRIPTION'&&(!validBox(v.box)||typeof v.ocr!=='string'||v.ocr.length>500))throw Error('missing visual evidence '+key);
   if(kind==='USER_SUPPLIED'&&(v.box!==undefined||v.ocr!==undefined))throw Error('invalid user-supplied origin '+key);
   fields.push({key,value:v.value.trim(),origin:kind,...(kind==='SOURCE_TRANSCRIPTION'?{box:[...v.box],ocr:v.ocr}: {})});
  };
  for(const k of sourceFields)add('source.'+k,input.source[k]);
  const currency=input.source.currency;
  if(!currency||!['SOURCE_TRANSCRIPTION','USER_SUPPLIED'].includes(currency.origin))return reject('currency not confirmed');
  add('source.currency',currency,currency.origin);
  if(norm(currency.value)!=='MAD'||norm(input.source.buyer.value)===norm(input.source.seller.value))return reject('currency or party conflict');
  if(!L.validDate(input.source.sourceDate.value))return reject('source date');
  add('quote.object',input.object,'USER_SUPPLIED');add('quote.date',input.date,'USER_SUPPLIED');
  if(!L.validDate(input.date.value))return reject('quote date');
  for(let i=0;i<input.rows.length;i++){
   const row=input.rows[i];for(const k of lineFields)add('row.'+i+'.'+k,row[k]);
   for(const [k,max] of [['quantity',6],['unitPriceHT',6],['rowTotal',2]])if(!number(row[k].value,max))return reject('invalid numeric cell '+i+'.'+k);
   add('row.'+i+'.vatRate',row.vatRate,'USER_SUPPLIED');
   if(!number(row.vatRate.value,6)||Number(row.vatRate.value.replace(',','.'))>100)return reject('invalid VAT');
  }
  for(const k of ['HT','VAT','TTC']){add('total.'+k,input.totals[k]);if(!number(input.totals[k].value,2))return reject('invalid source total '+k)}
  const snapshot=JSON.stringify({sha256:input.sha256,fields});
  return{status:'CONFIRMATION_REQUIRED',accepted:false,fields,snapshot,required:['visualSourceReviewed','buyerRoleConfirmed','netPriceHTConfirmed','noAdditionalDiscountConfirmed','vatReviewed','sourceTotalsReviewed','allRowsIncluded']};
 }catch(e){return reject(String(e))}
}
export function evaluateGuidedReview(input,confirmation,L){
 const p=inspectGuidedReview(input,L);if(p.status!=='CONFIRMATION_REQUIRED')return p;
 if(!confirmation||confirmation.snapshot!==p.snapshot||!p.required.every(k=>confirmation[k]===true)||!Array.isArray(confirmation.reviewedKeys)||new Set(confirmation.reviewedKeys).size!==p.fields.length||confirmation.reviewedKeys.length!==p.fields.length||!p.fields.every(f=>confirmation.reviewedKeys.includes(f.key)))return p;
 // Reconstruct only from reviewed transcriptions, not from computed totals.
 // VAT and quote fields intentionally human-supplied, never labelled source proof.
 const byKey=new Map(p.fields.map(f=>[f.key,f.value]));const v=k=>byKey.get(k);
 const rows=[['Client',v('source.buyer')],['Objet',v('quote.object')],['Date',v('quote.date')],['Devise','MAD'],['Designation','Unite','Quantite','PU HT','Total HT'],...input.rows.map((_,i)=>['designation','unit','quantity','unitPriceHT','rowTotal'].map(k=>v('row.'+i+'.'+k))),['Total HT',v('total.HT')],['Total TVA',v('total.VAT')],['Total TTC',v('total.TTC')]];
 const source={kind:'TEXT',name:'guided-transcription.txt',text:rows.map(r=>r.join('\t')).join('\n'),tables:[],warnings:['Human-reviewed transcription; not automatic OCR or independent verification of original pixels.']};
 const review=L.prepareReview(source);
 if(!review.evidence.structured||review.raw.lines.length!==input.rows.length||review.evidence.sourceRows?.length!==input.rows.length||review.evidence.sourceRows.some(r=>r.vatRate!==null))return reject('source rows do not reconcile');
 review.raw.lines=review.raw.lines.map((r,i)=>({...r,vatRate:Number(v('row.'+i+'.vatRate').replace(',','.'))}));
 const checked=L.validateReview(review);if(checked.status!=='READY')return{...reject('financial reconciliation failed'),issues:checked.issues.map(i=>i.code)};
 try{
  const draft=L.toDraft(review),totals=L.safeCalculatedTotals(draft);
  if(draft.type!=='DEVIS'||draft.status!=='DRAFT'||draft.number!==''||draft.payments.length!==0)return reject('draft invariant');
  return{status:'READY',accepted:true,actual:draft,totals,provenance:{sourceSha256:input.sha256,mode:'HUMAN_REVIEWED_TRANSCRIPTION',fields:p.fields,sourceReference:v('source.reference'),sourceDate:v('source.sourceDate'),seller:v('source.seller'),buyer:v('source.buyer'),snapshot:p.snapshot}};
 }catch(e){return reject('unsafe financial totals '+String(e))}
}
