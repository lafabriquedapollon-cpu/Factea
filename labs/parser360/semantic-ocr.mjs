// Lab only. Exact label aliases, no numeric corrections, missing-cell filling,
// inferred tax, guessing price basis, or changing the financial checker.
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
const joined=/^prix unitaire ht\s*prix total ht$/;
const aliases=new Map([['montant ht','Total HT'],['montant tva','Total TVA'],['montant ttc','Total TTC']]);
const amount=/^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d{1,2})?(?:\s*(?:MAD|DH|DHS))?$/i;
const isHeader=r=>r.some(x=>/^(designation|description|libelle|produit|service)$/.test(norm(x)))&&r.some(x=>/^(unite|unit|u)$/.test(norm(x)))&&r.some(x=>/^(quantite|qte|qty)$/.test(norm(x)))&&r.some(x=>/^(prix unitaire ht|pu ht)$/.test(norm(x))||joined.test(norm(x)));
function row(cells,changes,where){
 let r=[...cells];
 if(isHeader(r)){
  r=r.flatMap((c,i)=>{const k=norm(c);
   if(joined.test(k)){changes.push({where,index:i,from:c,to:['Prix unitaire HT','Prix total HT']});return['Prix unitaire HT','Prix total HT']}
   if(k==='tva%'||k==='remise%'){const to=k==='tva%'?'TVA %':'Remise %';changes.push({where,index:i,from:c,to:[to]});return[to]}
   return[c]});
 }else if(r.length>=2&&aliases.has(norm(r[0]))&&amount.test(String(r[1]).trim())&&r.slice(2).every(x=>/^(?:MAD|DH|DHS)?$/i.test(String(x).trim()))){
  const to=aliases.get(norm(r[0]));changes.push({where,index:0,from:r[0],to:[to]});r[0]=to;
 }
 return r;
}
export function normalizeCommercialLabels(source){
 const changes=[];
 const text=String(source.text??'').split(/\r?\n/).map((l,i)=>{if(!/[\t|]/.test(l))return l;const cells=l.split(/\t|\s*\|\s*/);const before=changes.length,r=row(cells,changes,'text:'+i);return changes.length===before?l:r.join('\t')}).join('\n');
 const tables=Array.isArray(source.tables)?source.tables.map((table,i)=>table.map((r,j)=>row(r,changes,'table:'+i+':'+j))):[];
 return{source:{...source,text,tables},changes};
}
export function evaluateSemantic(source,L){
 const n=normalizeCommercialLabels(source),r=L.prepareReview(n.source),v=L.validateReview(r),draft=v.status==='READY'?L.toDraft(r):null;
 return{changes:n.changes,extracted:n.source.text,accepted:!!draft,issues:v.issues.map(i=>i.code),rawLines:r.raw.lines,actual:draft?{client:draft.client,object:draft.object,date:draft.date,lines:draft.lines.map(({designation,unit,quantity,unitPriceHT,vatRate,discountPercent})=>({designation,unit,quantity,unitPriceHT,vatRate,discountPercent})),...L.calculate(draft),type:draft.type,status:draft.status,number:draft.number,payments:draft.payments}:null};
}