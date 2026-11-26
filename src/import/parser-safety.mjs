// FACTEA P0 candidate: strict source evidence, fail closed. No external calls.
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
const money=s=>{const x=String(s??'').trim().replace(/\s*(?:MAD|DHS?|DIRHAMS?)$/i,'').replace(/[\s\u00a0\u202f]/g,'');if(!/^\d+(?:[.,]\d{1,6})?$/.test(x))return null;const n=Number(x.replace(',','.'));return Number.isFinite(n)&&n<=1e12?n:null};
const cents=n=>Math.round((n+Number.EPSILON)*100);
const labels={ht:/^total\s+ht$/,vat:/^(?:total\s+)?tva(?:\s+\d+(?:[.,]\d+)?\s*%)?$/,ttc:/^total\s+ttc$/};
export function evidence(doc){
 const rows=String(doc.text??'').split(/\r?\n/).map(l=>l.split(/\t|\s*\|\s*/).map(x=>x.trim()));
 const totals={ht:[],vat:[],ttc:[]};const rates=[];let ambiguous=false;
 for(const row of rows){for(let i=0;i<row.length;i++){let key=norm(row[i]),raw=row[i+1];if(raw===undefined){const m=key.match(/^(total ht|total ttc|(?:total )?tva(?:\s+\d+(?:[.,]\d+)?\s*%)?)\s*[:=]?\s+(\d[\d\s.,]*(?:\s*(?:mad|dh|dhs))?)$/);if(m){key=m[1];raw=m[2]}}for(const [k,re] of Object.entries(labels)){if(!re.test(key))continue;const val=money(raw);if(val===null){ambiguous=true;continue}totals[k].push(cents(val));if(k==='vat'){const m=key.match(/(\d+(?:[.,]\d+)?)\s*%/);if(m)rates.push(Number(m[1].replace(',','.')))}}}}
 const unique=a=>[...new Set(a)];
 const result={kind:doc.kind,ht:unique(totals.ht),vat:unique(totals.vat),ttc:unique(totals.ttc),rates:unique(rates),ambiguous};
 return result;
}
const headerKeys={designation:/^(designation|article|description|libelle)$/,unit:/^(unite|unit)$/,quantity:/^(quantite|qte|qty)$/,unitPriceHT:/^(prix unitaire ht|pu ht|p\.u\. ht)$/,rowTotal:/^(prix total ht|total ht|montant ht)$/,vatRate:/^(tva|tva %|taux tva)$/,discountPercent:/^(remise|remise %|rabais)$/};
export function extract(doc,fallback){
 const ev=evidence(doc);
 if(doc.kind!=='PDF')return {raw:fallback,evidence:ev};
 const textRows=String(doc.text??'').split(/\r?\n/).map(l=>l.split('\t').map(x=>x.trim()));
 let rows=[],map=null,invalid=false,headers=0;
 for(const row of textRows){
 const h={};for(let j=0;j<row.length;j++)for(const [k,re] of Object.entries(headerKeys))if(re.test(norm(row[j])))h[k]=j;
 if(['designation','unit','quantity','unitPriceHT','rowTotal'].every(k=>k in h)){map=h;headers++;continue}
 if(!map)continue;
 if(row.length===1||row.some(x=>/^total (ht|ttc)$|^montant en lettres$|^arrete le present|^tva\b/.test(norm(x)))){map=null;continue}
 if(row.length<=Math.max(...Object.values(map))){invalid=true;continue}
 const designation=row[map.designation],unit=row[map.unit],quantity=money(row[map.quantity]),unitPriceHT=money(row[map.unitPriceHT]),rowTotal=money(row[map.rowTotal]),discountPercent=map.discountPercent===undefined?0:money(row[map.discountPercent]?.replace('%','')),vatRate=map.vatRate===undefined?(ev.rates.length===1?ev.rates[0]:null):money(row[map.vatRate]?.replace('%',''));
 if(!designation||!unit||quantity===null||quantity<=0||unitPriceHT===null||rowTotal===null||discountPercent===null||cents(quantity*unitPriceHT*(1-discountPercent/100))!==cents(rowTotal)){invalid=true;continue}
 rows.push({designation,unit,quantity,unitPriceHT,vatRate,discountPercent});
 }
 const raw={...fallback,client:{...fallback.client}};
 for(let i=0;i+1<textRows.length;i++){const h=textRows[i].map(norm);const c=h.findIndex(x=>/^(facture a|client|destinataire)$/.test(x)),o=h.indexOf('objet');if(c>=0&&o>=0&&textRows[i+1].length===h.length){raw.client.name=textRows[i+1][c];raw.object=textRows[i+1][o]}}
 if(headers&&rows.length&&!invalid){raw.lines=rows;ev.structured=true;ev.lineCount=rows.length}else{ev.structured=false;raw.lines=(raw.lines??[]).map(x=>({...x,vatRate:null}))}
 return {raw,evidence:ev};
}
export function check(canonical,ev,calculate){
 if(!ev)return canonical; // voice/manual workflow is separate; no file evidence
 const issues=[...canonical.issues.filter(x=>!x.code.startsWith('P0_'))];
 const add=(code,message)=>issues.push({code:'P0_'+code,field:'source.financial',severity:'ERROR',message});
 if(ev.kind==='PDF'&&!ev.structured)add('STRUCTURE','Structure PDF non confirmée : recommencer avec une source lisible ou créer manuellement.');
 const source=canonical.lines;
 if(!Array.isArray(source)||source.some(l=>!Number.isFinite(l.quantity)||l.quantity<=0||!Number.isFinite(l.unitPriceHT)||l.unitPriceHT<0||!Number.isFinite(l.vatRate)||l.vatRate<0||l.vatRate>100||!Number.isFinite(l.discountPercent)||l.discountPercent<0||l.discountPercent>100))add('NUMERIC','Valeurs financières incomplètes ou invalides.');
 if(source?.some(l=>l.origins?.vatRate==='DEFAULT'))add('VAT_SOURCE','TVA absente de la source : ne pas appliquer automatiquement la TVA par défaut.');
 if(ev.ambiguous||[ev.ht,ev.vat,ev.ttc].some(a=>a.length!==1))add('TOTALS_MISSING','Totaux HT, TVA et TTC source non confirmés ou ambigus. Import bloqué : créer manuellement si nécessaire.');
 else{
 const ht=ev.ht[0],vat=ev.vat[0],ttc=ev.ttc[0];
 if(ht+vat!==ttc)add('SOURCE_INCONSISTENT','Le document source présente des totaux incohérents (HT + TVA ≠ TTC).');
 if(!issues.some(x=>x.code==='P0_NUMERIC')){
 const actual=calculate({lines:source,globalDiscountPercent:canonical.quote.globalDiscountPercent});
 if(cents(actual.totalHT)!==ht||cents(actual.totalVAT)!==vat||cents(actual.totalTTC)!==ttc)add('MISMATCH','Écart financier : source HT '+(ht/100).toFixed(2)+' / TVA '+(vat/100).toFixed(2)+' / TTC '+(ttc/100).toFixed(2)+' MAD ; calcul HT '+actual.totalHT.toFixed(2)+' / TVA '+actual.totalVAT.toFixed(2)+' / TTC '+actual.totalTTC.toFixed(2)+' MAD.');
 }
 }
 if(ev.lineCount!==undefined&&source.length!==ev.lineCount)add('COUNT','Nombre de lignes différent de la table source.');
 return {...canonical,issues,status:issues.some(x=>x.severity==='ERROR')?'REVIEW_REQUIRED':'READY'};
}

