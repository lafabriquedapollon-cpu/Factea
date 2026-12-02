// Isolated BC adapter: preserve source rows and totals. Never infer tax or HT basis.
// Scope: exact eight-column layout with explicit metadata and blank remise.
// No product import, persistence or automatic confirmation.
const norm=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase().replace(/\s+/g,' ');
const headers=['article','designation','unite com.','qte com.','date livr.','remise','prix net','montant net'];
const clean=r=>{const a=r.map(x=>String(x??'').trim());while(a.length&&!a.at(-1))a.pop();return a};
const reject=(reason)=>({status:'REVIEW_REQUIRED',reason,accepted:false});
const amount=s=>{const x=String(s??'').trim().replace(/\s*(?:MAD|DH|DHS)$/i,'').trim();if(!/^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d{1,2})?$/.test(x))return null;const n=Number(x.replace(/[ \u00a0\u202f]/g,'').replace(',','.'));return Number.isSafeInteger(Math.round(n*100))?Math.round(n*100):null};
export function inspectPurchaseOrder(source){
 const tables=Array.isArray(source.tables)?source.tables:[];
 const candidates=tables.filter(t=>Array.isArray(t)&&t.some(r=>clean(r).map(norm).join('|')===headers.join('|')));
 const rows=candidates.length===1&&tables.length===1?candidates[0].map(clean):tables.length===0?String(source.text??'').split(/\r?\n/).map(x=>clean(x.split(/\t|\s*\|\s*/))):null;
 if(!rows)return reject('multiple/ambiguous tables');
 const headerIndices=rows.flatMap((r,i)=>r.map(norm).join('|')===headers.join('|')?[i]:[]);
 if(headerIndices.length!==1)return reject('unsupported/ambiguous header');
 const h=headerIndices[0],meta=new Map(),items=[],totals=new Map();let summary=false;
 for(const r of rows.slice(0,h)){
  if(!r.length)continue;const k=norm(r[0]);
  if(!['client','objet','date','devise'].includes(k)||r.length!==2||!r[1]||meta.has(k))return reject('ambiguous metadata');
  meta.set(k,r[1]);
 }
 if(meta.size!==4||norm(meta.get('devise'))!=='mad')return reject('missing metadata or currency');
 for(const r of rows.slice(h+1)){
  if(!r.length)return reject('unresolved blank row');
  const k=norm(r[0]);
  if(['sous-total','montant ht','montant tva','montant ttc'].includes(k)){
   summary=true;if(r.length!==2||totals.has(k)||amount(r[1])===null)return reject('ambiguous total');totals.set(k,r[1]);continue;
  }
  if(summary||r.length!==8||r.some(x=>/[\t|\r\n]/.test(x))||!r[0]||!r[1]||!r[2]||!r[3]||!r[4]||r[5]!==''||!r[6]||!r[7])return reject('unsupported row or discount');
  items.push({key:JSON.stringify([items.length,...r]),raw:r});
 }
 if(!items.length||items.length>100||!['montant ht','montant tva','montant ttc'].every(k=>totals.has(k)))return reject('missing items/totals');
 if(totals.has('sous-total')&&amount(totals.get('sous-total'))!==amount(totals.get('montant ht')))return reject('subtotal mismatch');
 if(amount(totals.get('montant ht'))+amount(totals.get('montant tva'))!==amount(totals.get('montant ttc')))return reject('inconsistent source totals');
 const snapshot=JSON.stringify({meta:[...meta],rows:items.map(x=>x.raw),totals:[...totals]});
 return{status:'CONFIRMATION_REQUIRED',accepted:false,items,meta:[...meta],totals:[...totals],snapshot,required:['net unit price is HT','blank discount means no additional discount','VAT per source row']};
}
export function evaluatePurchaseOrder(source,confirmation,L){
 const p=inspectPurchaseOrder(source);if(p.status!=='CONFIRMATION_REQUIRED')return p;
 if(!confirmation||confirmation.snapshot!==p.snapshot||confirmation.basis!=='NET_HT'||confirmation.blankDiscountConfirmed!==true||!Array.isArray(confirmation.rows)||confirmation.rows.length!==p.items.length||confirmation.rows.some((r,i)=>r.key!==p.items[i].key||r.confirmed!==true||!Number.isFinite(r.vatRate)||r.vatRate<0||r.vatRate>100))return p;
 const labels={'montant ht':'Total HT','montant tva':'Total TVA','montant ttc':'Total TTC'};
 const meta=p.meta.map(([k,v])=>[k==='devise'?'Devise':k==='client'?'Client':k==='objet'?'Objet':'Date',v]);
 const rows=[...meta,['Designation','Unite','Quantite','PU HT','Total HT'],...p.items.map(({raw:r})=>[r[1],r[2],r[3],r[6],r[7]]),...p.totals.filter(([k])=>k!=='sous-total').map(([k,v])=>[labels[k],v])];
 const normalized={kind:'TEXT',name:source.name,text:rows.map(r=>r.join('\t')).join('\n'),tables:[],warnings:['Lab: HT and discount basis explicitly confirmed; VAT human-confirmed per line, absent from source.']};
 const review=L.prepareReview(normalized);
 if(!review.evidence.structured||review.raw.lines.length!==p.items.length||review.evidence.sourceRows?.some(r=>r.vatRate!==null))return reject('source reconciliation unavailable');
 const provenance=review.raw.lines.map((l,i)=>({key:p.items[i].key,vatSource:'HUMAN_CONFIRMED',sourceVat:null,confirmedVatRate:confirmation.rows[i].vatRate}));
 review.raw.lines=review.raw.lines.map((l,i)=>({...l,vatRate:confirmation.rows[i].vatRate}));
 const v=L.validateReview(review);if(v.status!=='READY')return{...reject('financial mismatch'),issues:v.issues.map(x=>x.code),provenance};
 const draft=L.toDraft(review);
 return{status:'READY',accepted:true,provenance,sourceSnapshot:p.snapshot,actual:{client:draft.client,object:draft.object,date:draft.date,lines:draft.lines.map(({designation,unit,quantity,unitPriceHT,vatRate,discountPercent})=>({designation,unit,quantity,unitPriceHT,vatRate,discountPercent})),...L.calculate(draft),type:draft.type,status:draft.status,number:draft.number,payments:draft.payments}};
}
