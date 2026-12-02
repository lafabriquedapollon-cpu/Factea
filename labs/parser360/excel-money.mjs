// Lab-only: unambiguous US grouped decimal text in known Excel money cells.
// Preserve original evidence; never normalize identity, units, quantities or rates.
const norm=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase().replace(/\s+/g,' ');
const keys={designation:/^(designation|article|description|libelle|produit|service)$/,unit:/^(unite|unit|u)$/,quantity:/^(quantite|qte|qty)$/,price:/^(prix unitaire ht|pu ht|p\.u\. ht|prix ht)$/,amount:/^(prix total ht|total ht|montant ht|total net ht)$/};
const summary=/^(?:(?:total|net) ht|(?:total )?tva(?: \d+(?:[.,]\d+)? ?%)?|(?:total|net(?: a payer)?) ttc|montant (?:ht|tva|ttc))$/;
function header(row){const m={};for(const [i,c] of row.entries())for(const [k,re] of Object.entries(keys))if(re.test(norm(c))){if(k in m)return null;m[k]=i}return Object.keys(keys).every(k=>k in m)?m:null}
export function normalizeExcelMoney(source){
 const changes=[];if(source?.kind!=='EXCEL'||!Array.isArray(source.tables)||!source.tables.every(t=>Array.isArray(t)&&t.every(r=>Array.isArray(r)&&r.every(v=>typeof v==='string'))))return{source,changes};
 const flatten=t=>t.flat().map(r=>r.join(' | ')).join('\n').trim();
 // Refuse to overwrite distinct or contradictory textual evidence.
 if(String(source.text).trim()!==flatten(source.tables))return{source,changes};
 const tables=source.tables.map((t,ti)=>{let map=null;return t.map((cells,ri)=>{const r=[...cells],h=header(r);if(h){map=h;return r}
  const apply=ci=>{const from=r[ci];if(typeof from!=='string')return;const x=from.trim();if(!/^\d{1,3}(?:,\d{3})+\.\d{2}$/.test(x))return;const to=x.replace(/,/g,'');changes.push({table:ti,row:ri,column:ci,from,to});r[ci]=to};
  const totals=r.map((v,i)=>summary.test(norm(v))?i:-1).filter(i=>i>=0);
  if(totals.length){map=null;for(const i of totals)apply(i+1);return r}
  if(r.every(v=>!v.trim()))map=null;
  if(map&&r[map.designation]?.trim()&&r[map.unit]?.trim()){apply(map.price);apply(map.amount)}
  return r;
 })});
 return{source:changes.length?{...source,tables,text:flatten(tables)}:source,changes};
}
