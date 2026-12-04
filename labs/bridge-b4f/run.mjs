import fs from 'node:fs';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {extract} from './roles.mjs';
const d=JSON.parse(fs.readFileSync('../bridge-b4d/inputs.json','utf8'));
assert.equal(d.cases.length,300);
assert.equal(new Set(d.cases.map(c=>c.message)).size,300);
const out=[];
for(const {id,message} of d.cases){
 const t=performance.now(),r=extract(message,d.catalog),ms=performance.now()-t;
 out.push({id,prediction:{...r.prediction,basis:r.evidence?.basis??null},reason:r.reason,evidence:r.evidence??null,latency_ms:ms});
}
assert.equal(new Set(out.map(r=>r.id)).size,300);
fs.writeFileSync(process.argv[2]+'/predictions.json',JSON.stringify(out,null,2)+'\n');
console.log('B4F_PREDICTIONS',out.length);
