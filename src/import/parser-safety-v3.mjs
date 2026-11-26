// P0-B: conservative structured extraction and independent source reconciliation.
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
const cents=n=>Math.round((n+Number.EPSILON)*100);
const numeric=(s,maxDecimals=6)=>{
 if(typeof s==='number')return Number.isFinite(s)&&s>=0&&s<=1e12?s:null;
 let x=String(s??'').trim().replace(/\s*(?:MAD|DHS?|DIRHAMS?|%)$/i,'').trim();
 if(!/^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d+)?$/.test(x))return null;
 x=x.replace(/[ \u00a0\u202f]/g,'').replace(',','.');
 if((x.split('.')[1]??'').length>maxDecimals)return null;
 const n=Number(x);return Number.isFinite(n)&&n<=1e12?n:null;
};
const money=s=>/%/.test(String(s??""))?null:numeric(s,2);
const unique=a=>[...new Set(a)];
const labels={ht:/^(?:total|net)\s+ht$/,vat:/^(?:total\s+)?tva(?:\s+\d+(?:[.,]\d+)?\s*%)?$/,ttc:/^(?:total|net(?: a payer)?)\s+ttc$/};
const headerKeys={designation:/^(designation|article|description|libelle|produit|service)$/,unit:/^(unite|unit|u)$/,quantity:/^(quantite|qte|qty)$/,unitPriceHT:/^(prix unitaire ht|pu ht|p\.u\. ht|prix ht)$/,rowTotal:/^(prix total ht|total ht|montant ht|total net ht)$/,vatRate:/^(tva|tva %|taux tva|taux tva %)$/,discountPercent:/^(remise|remise %|rabais|rabais %)$/};
const textRows=d=>String(d.text??'').split(/\r?\n/).map(l=>l.split(/\t|\s*\|\s*/).map(x=>x.trim()));
const tableRows=d=>Array.isArray(d.tables)?d.tables.filter(t=>Array.isArray(t)&&t.every(Array.isArray)).map(t=>t.map(r=>r.map(x=>String(x??'').trim()))):[];
const summaryLabel=k=>Object.values(labels).some(re=>re.test(k))||/^remise globale(?: %| \(mad\))?$|^total lignes ht$|^sous.total|^montant en lettres|^arrete le present|^page \d+|^le client$|^le gerant$/.test(k);
function readEvidence(doc){
 const rows=[...textRows(doc),...(doc.kind==='EXCEL'||doc.kind==='WORD'?tableRows(doc).flat():[])];
 const totals={ht:[],vat:[],ttc:[]},rateValues=new Map(),globalDiscounts=[];let ambiguous=false;
 for(const row of rows){
 // A table header with quantity, designation and price is not a total row.
 if(row.some(x=>headerKeys.designation.test(norm(x)))&&row.some(x=>headerKeys.quantity.test(norm(x))))continue;
 for(let i=0;i<row.length;i++){
 let key=norm(row[i]),raw=row[i+1];if(raw===undefined){
 // Flattened Word text often contains isolated cell labels. They are not amount evidence.
 if(Object.values(labels).some(re=>re.test(key))||/^remise globale(?: %)?$/.test(key))continue;
 const m=key.match(/^(total ht|net ht|total ttc|net ttc|net a payer ttc|(?:total )?tva(?:\s+\d+(?:[.,]\d+)?\s*%)?|remise globale(?: %)?)\s*[:=]?\s+(\d[\d\s.,]*(?:\s*(?:mad|dh|dhs|%))?)$/);
 if(m){key=m[1];raw=m[2]}}
 if(/^remise globale(?: %)?$/.test(key)&&raw!==undefined&&(/%/.test(key)||/%/.test(raw))){const n=numeric(raw);if(n!==null&&n<=100)globalDiscounts.push(n);else ambiguous=true;continue}
 for(const [k,re] of Object.entries(labels)){
 if(!re.test(key))continue;
 const val=money(raw);if(val===null){ambiguous=true;continue}
 const rate=k==='vat'?key.match(/(\d+(?:[.,]\d+)?)\s*%/):null;
 if(rate){const r=Number(rate[1].replace(',','.'));if(r>100){ambiguous=true;continue}const a=rateValues.get(r)??[];a.push(cents(val));rateValues.set(r,a)}else totals[k].push(cents(val));
 }
 }}
 const breakdown=[...rateValues.entries()].map(([rate,amounts])=>({rate,amounts:unique(amounts)}));
 if(breakdown.some(x=>x.amounts.length!==1))ambiguous=true;
 const breakdownSum=breakdown.length&&breakdown.every(x=>x.amounts.length===1)?breakdown.reduce((a,x)=>a+x.amounts[0],0):null;
 if(breakdownSum!==null){if(totals.vat.length&&totals.vat.some(v=>v!==breakdownSum))ambiguous=true;else if(!totals.vat.length)totals.vat.push(breakdownSum)}
 if(unique(globalDiscounts).length>1)ambiguous=true;
 return {kind:doc.kind,ht:unique(totals.ht),vat:unique(totals.vat),ttc:unique(totals.ttc),rates:breakdown.map(x=>x.rate),vatBreakdown:breakdown,globalDiscounts:unique(globalDiscounts),ambiguous};
}
export const evidence=readEvidence;
function getMap(row){const h={};for(let j=0;j<row.length;j++)for(const [k,re] of Object.entries(headerKeys))if(re.test(norm(row[j]))){if(k in h)return null;h[k]=j}return ['designation','unit','quantity','unitPriceHT','rowTotal'].every(k=>k in h)?h:null}
function parseRows(rows,ev){
 const lines=[],sourceRows=[];let map=null,invalid=false,headers=0;
 for(const row of rows){
 const h=getMap(row);if(h){map=h;headers++;continue}
 if(!map)continue;
 if(row.every(x=>!x)){map=null;continue}
 if(row.some(x=>summaryLabel(norm(x)))){map=null;continue}
 if(row.length===1){ // A single textual continuation could change the item; fail closed rather than silently drop.
 if(row[0]&&!/^page \d+|^devis\b/.test(norm(row[0])))invalid=true;map=null;continue}
 if(row.length<=Math.max(...Object.values(map))){invalid=true;continue}
 const designation=row[map.designation],unit=row[map.unit],quantity=numeric(row[map.quantity]),unitPriceHT=numeric(row[map.unitPriceHT]),rowTotal=money(row[map.rowTotal]),discountPercent=map.discountPercent===undefined?0:numeric(row[map.discountPercent]),vatRate=map.vatRate===undefined?(ev.rates.length===1?ev.rates[0]:null):numeric(row[map.vatRate]);
 if(!designation||!unit||quantity===null||quantity<=0||unitPriceHT===null||rowTotal===null||discountPercent===null||discountPercent>100||cents(cents(quantity*unitPriceHT)/100*(1-discountPercent/100))!==cents(rowTotal)){invalid=true;continue}
 if(vatRate!==null&&vatRate>100){invalid=true;continue}
 lines.push({designation,unit,quantity,unitPriceHT,vatRate,discountPercent});sourceRows.push({designation,unit,quantity,unitPriceHT,vatRate,discountPercent,rowTotalCents:cents(rowTotal)});
 }
 return {lines,sourceRows,valid:headers>0&&lines.length>0&&!invalid,headers};
}
export function extract(doc,fallback){
 const ev=evidence(doc),raw={...fallback,client:{...fallback.client}};
 const txt=textRows(doc),tables=tableRows(doc);
 // PDF/OCR: use positional text. Excel/Word: use original cell arrays, not flattened guessed candidates.
 const sources=doc.kind==='EXCEL'||doc.kind==='WORD'?tables:[txt];
 const candidates=sources.map(r=>parseRows(r,ev)).filter(x=>x.headers);
 const valid=candidates.length>0&&candidates.every(x=>x.valid);
 if(valid){raw.lines=candidates.flatMap(x=>x.lines);ev.sourceRows=candidates.flatMap(x=>x.sourceRows);ev.structured=true;ev.lineCount=raw.lines.length}
 else{ev.structured=false;raw.lines=(fallback.lines??[]).map(x=>({...x,vatRate:null}))}
 for(const rows of [txt,...(doc.kind==='EXCEL'||doc.kind==='WORD'?tables:[])]){
 for(let i=0;i<rows.length;i++){const h=rows[i].map(norm);const c=h.findIndex(x=>/^(facture a|client|destinataire)$/.test(x)),o=h.indexOf('objet');
 if(c>=0&&o>=0&&rows[i+1]?.length===h.length){raw.client.name=rows[i+1][c];raw.object=rows[i+1][o]}
 else {if(c>=0&&rows[i][c+1]&&c+1!==o)raw.client.name=rows[i][c+1];if(o>=0&&rows[i][o+1])raw.object=rows[i][o+1]}
 const date=h.findIndex(x=>x==='date');if(date>=0&&rows[i][date+1])raw.date=rows[i][date+1];
 }}
 if(ev.globalDiscounts.length===1)raw.globalDiscountPercent=ev.globalDiscounts[0];
 return {raw,evidence:ev};
}
const eqQty=(a,b)=>Math.abs(a-b)<1e-9;
const rowCents=l=>cents(cents(l.quantity*l.unitPriceHT)/100*(1-l.discountPercent/100));
function sameItem(a,b){return !!a&&!!b&&norm(a.designation)===norm(b.designation)&&norm(a.unit)===norm(b.unit)&&a.unitPriceHT===b.unitPriceHT&&Number.isFinite(a.vatRate)&&a.vatRate===b.vatRate&&a.discountPercent===b.discountPercent&&Number.isFinite(a.quantity)&&Number.isFinite(b.quantity)&&a.quantity>0&&b.quantity>0}
export function canMerge(a,b){return sameItem(a,b)&&rowCents({...a,quantity:a.quantity+b.quantity})===rowCents(a)+rowCents(b)}
export function mergeRows(a,b){return canMerge(a,b)?{...a,quantity:Math.round((a.quantity+b.quantity)*1e6)/1e6}:null}
export function matchSourceRows(lines,source){
 let pos=0;
 for(const line of lines){
  const first=source[pos];if(!first||line.unitPriceHT!==first.unitPriceHT||line.discountPercent!==first.discountPercent||(first.vatRate!==null&&line.vatRate!==first.vatRate))return false;
  let qty=first.quantity,amount=first.rowTotalCents,used=1;pos++;
  while(qty<line.quantity&&!eqQty(qty,line.quantity)){
   const next=source[pos];if(!sameItem(first,next))return false;qty+=next.quantity;amount+=next.rowTotalCents;used++;pos++;
  }
  if(!eqQty(qty,line.quantity)||rowCents(line)!==amount)return false;
  if(used>1&&(norm(first.designation)!==norm(line.designation)||norm(first.unit)!==norm(line.unit)))return false;
 }
 return pos===source.length;
}
export function vatRows(lines,discount,ev){
 const groups=new Map();
 for(const l of lines){if(!Number.isFinite(l.vatRate))continue;const amount=l.quantity*l.unitPriceHT*(1-l.discountPercent/100)*(1-discount/100)*l.vatRate/100;groups.set(l.vatRate,(groups.get(l.vatRate)??0)+amount)}
 return (ev.vatBreakdown??[]).map(x=>({rate:x.rate,source:x.amounts.length===1?x.amounts[0]/100:null,calculated:groups.has(x.rate)?cents(groups.get(x.rate))/100:null}));
}
export function check(canonical,ev,calculate){
 if(!ev)return canonical; // voice/manual path kept separate
 const issues=[...canonical.issues.filter(x=>!x.code.startsWith('P0_'))];
 const add=(code,message)=>issues.push({code:'P0_'+code,field:'source.financial',severity:'ERROR',message});
 if(!ev.structured)add('STRUCTURE','Structure des articles non confirmée. Recommencez avec une source lisible ou créez le devis manuellement.');
 const lines=canonical.lines,discount=canonical.quote.globalDiscountPercent;
 const valid=Array.isArray(lines)&&lines.length>0&&Number.isFinite(discount)&&discount>=0&&discount<=100&&lines.every(l=>Number.isFinite(l.quantity)&&l.quantity>0&&Number.isFinite(l.unitPriceHT)&&l.unitPriceHT>=0&&Number.isFinite(l.vatRate)&&l.vatRate>=0&&l.vatRate<=100&&Number.isFinite(l.discountPercent)&&l.discountPercent>=0&&l.discountPercent<=100);
 if(!valid)add('NUMERIC','Valeurs financières incomplètes ou invalides.');
 if(lines?.some(l=>l.origins?.vatRate==='DEFAULT'))add('VAT_SOURCE','TVA non confirmée : vérifiez le taux sur le document source.');
 if(ev.ambiguous||[ev.ht,ev.vat,ev.ttc].some(a=>a.length!==1))add('TOTALS_MISSING','Totaux HT, TVA et TTC source non confirmés ou ambigus. Import bloqué.');
 else{
 const ht=ev.ht[0],vat=ev.vat[0],ttc=ev.ttc[0];
 if(ht+vat!==ttc)add('SOURCE_INCONSISTENT','Totaux source incohérents : HT + TVA ≠ TTC.');
 if(valid){
 const actual=calculate({lines,globalDiscountPercent:discount});
 if(cents(actual.totalHT)!==ht||cents(actual.totalVAT)!==vat||cents(actual.totalTTC)!==ttc)add('MISMATCH','Écart financier : source HT '+(ht/100).toFixed(2)+' / TVA '+(vat/100).toFixed(2)+' / TTC '+(ttc/100).toFixed(2)+' MAD ; calcul HT '+actual.totalHT.toFixed(2)+' / TVA '+actual.totalVAT.toFixed(2)+' / TTC '+actual.totalTTC.toFixed(2)+' MAD.');
 if(ev.vatBreakdown?.length){const groups=new Map();for(const l of lines){const amount=l.quantity*l.unitPriceHT*(1-l.discountPercent/100)*(1-discount/100)*l.vatRate/100;groups.set(l.vatRate,(groups.get(l.vatRate)??0)+amount)}
 if(ev.vatBreakdown.some(x=>x.amounts.length!==1||!groups.has(x.rate)||cents(groups.get(x.rate))!==x.amounts[0])||[...groups.keys()].some(r=>!ev.rates.includes(r)))add('VAT_BREAKDOWN','Ventilation par taux de TVA différente de la source.');
 }
 }}
 if(ev.lineCount!==undefined&&(!ev.sourceRows?.length||!valid)&&lines.length!==ev.lineCount)add("COUNT","Nombre de lignes différent de la table source.");
 // Equal overall amounts are not proof of equal line values: check each independently.
 if(valid&&ev.sourceRows?.length&&!matchSourceRows(lines,ev.sourceRows))add("ROW_MISMATCH","Les articles ne correspondent pas aux lignes source : rétablissez les lignes ou fusionnez uniquement les articles identiques.");
 if(ev.globalDiscounts?.length===1&&discount!==ev.globalDiscounts[0])add('GLOBAL_DISCOUNT','Remise globale différente de la source.');
 return {...canonical,issues,status:issues.some(x=>x.severity==='ERROR')?'REVIEW_REQUIRED':'READY'};
}

