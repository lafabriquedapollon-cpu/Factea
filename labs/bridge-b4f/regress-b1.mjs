import fs from 'node:fs';
import assert from 'node:assert/strict';
import {extract} from './roles.mjs';
const d=JSON.parse(fs.readFileSync('../bridge-b4b/engine-inputs.json','utf8'));
const references=JSON.parse(fs.readFileSync('../bridge-b4b/references_REVIEW_REQUIRED.json','utf8')).references;
const labels=new Map(references.map(r=>[r.id,r.expected]));
assert.equal(d.cases.length,300);assert.equal(labels.size,300);
const rows=[];let exact=0,clearExact=0,critical=0,abst=0;
for(const c of d.cases){
 const a=extract(c.message,d.catalog).prediction,e=labels.get(c.id);
 assert(e);const differences=Object.keys(e).filter(k=>k==='attributes'?JSON.stringify([...a[k]].sort())!==JSON.stringify([...e[k]].sort()):a[k]!==e[k]);
 const bad=['product','quantity','quoted_amount','unit_price_ht'].some(k=>a[k]!==null&&a[k]!==e[k])||(e.abstain&&!a.abstain);
 exact+=!differences.length;clearExact+=!differences.length&&!e.abstain;critical+=bad;abst+=e.abstain&&a.abstain;rows.push({id:c.id,prediction:a,differences,critical:bad});
}
const summary={attempted:rows.length,exact,clearExact,critical_reference_disagreements:critical,abstention_correct:abst,admission:'NOT_CERTIFIED'};
fs.writeFileSync(process.argv[2]+'/b1-regression.json',JSON.stringify({summary,rows},null,2)+'\n');
console.log('B4F_B1_REGRESSION',JSON.stringify(summary));
assert.equal(critical,0);assert.equal(abst,120);assert(exact>=285);
