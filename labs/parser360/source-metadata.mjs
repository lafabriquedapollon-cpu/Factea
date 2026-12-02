// Lab-only fail-closed metadata evidence. Never infer the client or currency
// from a financial total when a contradictory declaration is present.
const norm=s=>String(s??'').normalize('NFKC').trim().replace(/\s+/g,' ').toUpperCase();
const label=s=>{const k=norm(s).normalize('NFD').replace(/\p{M}/gu,'').replace(/[:\-]\s*$/,'').trim();return ['CLIENT','DESTINATAIRE','FACTURE A'].includes(k)?'client':k==='OBJET'?'object':k==='DATE'?'date':k==='DEVISE'?'currency':null};
const dateKey=s=>{const m=String(s).trim().match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);return m?m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'):norm(s)};
const currencyKey=s=>/^(MAD|DH|DHS|DIRHAM|DIRHAMS)$/.test(norm(s))?'MAD':norm(s);
export function checkMetadata(sources){
 const values={client:new Set(),object:new Set(),date:new Set(),currency:new Set()};
 const add=(k,v)=>{if(!k||!String(v??'').trim())return;values[k].add(k==='date'?dateKey(v):k==='currency'?currencyKey(v):norm(v))};
 for(const source of sources){
  if(!source)continue;
  const text=String(source.text??'');
  const rawRows=text.split(/\r?\n/).filter(l=>l.trim()).map(l=>l.split(/\t|\s*\|\s*/).map(c=>c.trim()));
  const inspect=(rows,flat)=>{for(let i=0;i<rows.length;i++){
   const row=rows[i];if(!row.length)continue;
   // Examine explicit secondary cells too, before the first-cell/flattened logic.
   // This is conservative: a label in a data cell can force a human review.
   for(let j=1;j<row.length;j++){
    const secondary=label(row[j]);if(secondary&&row[j+1]?.trim()&&!label(row[j+1]))add(secondary,row[j+1]);
    const inline=String(row[j]??'').match(/^(client|destinataire|facture [aà]|objet|date|devise)\s*[:\-]\s*(.+)$/i);if(inline)add(label(inline[1]),inline[2]);
   }
   const k=label(row[0]);
   // Explicit paired headings followed by their value row.
   if(k==='client'&&label(row[1])==='object'&&rows[i+1]?.length>=2){add('client',rows[i+1][0]);add('object',rows[i+1][1]);continue}
   if(k){if(row[1]?.trim())add(k,row[1]);else if(flat&&row.length===1&&rows[i+1]?.length===1&&!label(rows[i+1][0])){add(k,rows[i+1][0]);i++}continue}
   const first=String(row[0]??'');const inline=first.match(/^(client|destinataire|facture [aà]|objet|date|devise)\s*[:\-]\s*(.+)$/i);
   if(inline){add(label(inline[1]),inline[2]);continue}
   if(source.kind==='IMAGE'&&row.length===1){const spaced=first.match(/^(client|destinataire|facture [aà]|objet|date|devise)\s+(.+)$/i);if(spaced)add(label(spaced[1]),spaced[2])}
  }};
  inspect(rawRows,source.kind==='WORD');
  for(const table of source.tables??[])if(Array.isArray(table))inspect(table,false);
  // Recognize explicit money suffix/prefix, not an arbitrary currency-like word in a description.
  for(const m of text.matchAll(/(?:\d[\d \u00a0\u202f.,]*\s*(MAD|DHS?|DIRHAMS?|EUR|USD|GBP|CAD|CHF|DZD|TND|AED|SAR|JPY|CNY|AUD|NZD|INR|EGP|TRY|ZAR|QAR|KWD|BHD|OMR|SEK|NOK|DKK|PLN|HKD|SGD|KRW|€|\$|£)(?![\p{L}\p{N}])|(?:^|[ \t|])(MAD|EUR|USD|GBP|CAD|CHF|DZD|TND|AED|SAR|JPY|CNY|AUD|NZD|INR|EGP|TRY|ZAR|QAR|KWD|BHD|OMR|SEK|NOK|DKK|PLN|HKD|SGD|KRW|€|\$|£)\s*\d)/giu))add('currency',m[1]??m[2]);
 }
 for(const k of ['client','object','date'])if(values[k].size>1)return{ok:false,reason:'conflicting '+k,evidence:[...values[k]]};
 if([...values.currency].some(v=>v!=='MAD'))return{ok:false,reason:'unsupported or conflicting currency',evidence:[...values.currency]};
 return{ok:true,values:Object.fromEntries(Object.entries(values).map(([k,v])=>[k,[...v]]))};
}
