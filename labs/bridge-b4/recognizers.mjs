import fs from 'node:fs';import {createRequire} from 'node:module';import {d,time} from './shared.mjs';const require=createRequire(import.meta.url),R=require('@microsoft/recognizers-text-suite');
const out=process.argv[2],rows=[];
for(const c of d.cases){const culture=c.lang==='ar'?'ar-ar':'fr-fr';const q=await time(()=>R.recognizeNumber(c.message,culture));const currency=R.recognizeCurrency(c.message,culture);rows.push({id:c.id,culture,numbers:q.value.map(n=>({text:n.text,start:n.start,end:n.end,value:n.resolution?.value})),currency:currency.map(n=>({text:n.text,start:n.start,end:n.end,resolution:n.resolution})),latency_ms:q.ms})}
fs.writeFileSync(out+'/numbers.json',JSON.stringify(rows,null,2)+'\n');console.log('RECOGNIZERS_SMOKE',rows.length)
