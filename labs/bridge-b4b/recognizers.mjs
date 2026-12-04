import fs from 'node:fs';import {createRequire} from 'node:module';import {d,time} from './shared.mjs';const require=createRequire(import.meta.url),R=require('@microsoft/recognizers-text-suite');
const out=process.argv[2],rows=[],baseline=[];
const normDigits=s=>s.replace(/[\u0660-\u0669\u06f0-\u06f9]/g,ch=>String(ch.charCodeAt(0)&15));
if(normDigits('١٢٣ ۴۵۶ ch7al')!=='123 456 ch7al')throw Error('digit normalization');
for(const c of d.cases){
 const culture=c.lang==='ar'?'ar-ar':'fr-fr',s=normDigits(c.message);
 const fmt=(n,source)=>({text:c.message.slice(n.start,n.end+1),start:n.start,end:n.end,value:n.resolution?.value,source});
 const q=await time(()=>R.recognizeNumber(c.message,culture));baseline.push({id:c.id,culture,numbers:q.value.map(n=>fmt(n,'original:'+culture)),latency_ms:q.ms});
 const r=await time(()=>[...R.recognizeNumber(s,culture).map(n=>fmt(n,'normalized:'+culture)),...(culture!=='fr-fr'?R.recognizeNumber(s,'fr-fr').map(n=>fmt(n,'normalized:fr-fr')):[])]);
 const unique=[...new Map(r.value.map(n=>[JSON.stringify([n.start,n.end,n.value]),n])).values()];
 if(s.length!==c.message.length)throw Error('span mapping changed');
 rows.push({id:c.id,culture,numbers:unique,latency_ms:r.ms,normalization:'decimal digit substitution only; numeric candidates, not roles'});
}
fs.writeFileSync(out+'/numbers-baseline.json',JSON.stringify(baseline,null,2)+'\n');
fs.writeFileSync(out+'/numbers.json',JSON.stringify(rows,null,2)+'\n');console.log('RECOGNIZERS_SMOKE',rows.length)
