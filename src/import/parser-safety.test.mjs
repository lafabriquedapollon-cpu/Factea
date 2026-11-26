import assert from 'node:assert/strict';import fs from 'node:fs';import {extract,check,evidence} from './parser-safety.mjs';
const trace=JSON.parse(fs.readFileSync(new URL('../../fixtures/p0-real-pdf-trace.json',import.meta.url),'utf8'));const doc={kind:'PDF',text:trace.text,tables:trace.tables};const result=extract(doc,trace.raw);
const round=n=>Math.round((n+Number.EPSILON)*100)/100;const calculate=e=>{let h=e.lines.reduce((a,l)=>a+round(round(l.quantity*l.unitPriceHT)*(1-l.discountPercent/100)),0)*(1-e.globalDiscountPercent/100),v=e.lines.reduce((a,l)=>a+l.quantity*l.unitPriceHT*(1-l.discountPercent/100)*(1-e.globalDiscountPercent/100)*l.vatRate/100,0);return{totalHT:round(h),totalVAT:round(v),totalTTC:round(round(h)+round(v))}};
const make=lines=>({lines:structuredClone(lines),quote:{globalDiscountPercent:0},issues:[],status:'READY'});let n=0;function test(name,f){f();n++;console.log('PASS '+name)}
test('real source: correct row and labels',()=>{assert.equal(result.raw.lines.length,1);assert.equal(result.raw.lines[0].designation,'ARTICLE SYNTHETIQUE');assert.equal(result.raw.lines[0].unit,'Pièce');assert.equal(result.raw.lines[0].vatRate,10);assert.equal(result.raw.client.name,'CLIENT SYNTHETIQUE');assert.equal(result.raw.object,'TEST RECUPERATION')});
test('real source: financial reconciliation',()=>assert.equal(check(make(result.raw.lines),result.evidence,calculate).status,'READY'));
test('baseline phantom row blocked',()=>assert.equal(check(make(trace.canonical.lines),result.evidence,calculate).status,'REVIEW_REQUIRED'));
test('wrong VAT blocked',()=>{const c=make(result.raw.lines);c.lines[0].vatRate=20;assert.equal(check(c,result.evidence,calculate).status,'REVIEW_REQUIRED')});
test('one cent mismatch blocked',()=>{const c=make(result.raw.lines);c.lines[0].unitPriceHT+=.00004;assert.equal(check(c,result.evidence,calculate).status,'REVIEW_REQUIRED')});
test('missing totals blocked',()=>assert.equal(check(make(result.raw.lines),{...result.evidence,ttc:[]},calculate).status,'REVIEW_REQUIRED'));
test('ambiguous totals blocked',()=>assert.equal(check(make(result.raw.lines),{...result.evidence,ht:[6545455,9000000]},calculate).status,'REVIEW_REQUIRED'));
test('source inconsistent blocked',()=>assert.equal(check(make(result.raw.lines),{...result.evidence,ttc:[7200001]},calculate).status,'REVIEW_REQUIRED'));
test('nonfinite blocked',()=>{const c=make(result.raw.lines);c.lines[0].quantity=NaN;assert.equal(check(c,result.evidence,calculate).status,'REVIEW_REQUIRED')});
test('unverified PDF table blocked',()=>assert.equal(check(make(result.raw.lines),{...result.evidence,structured:false},calculate).status,'REVIEW_REQUIRED'));
test('missing default VAT blocked',()=>{const c=make(result.raw.lines);c.lines[0].origins={vatRate:'DEFAULT'};assert.equal(check(c,result.evidence,calculate).status,'REVIEW_REQUIRED')});
test('unknown VAT no default inferred',()=>{const x=extract({...doc,text:doc.text.replace('TVA 10%','TVA')},trace.raw);assert.equal(x.raw.lines[0].vatRate,null)});
console.log('TESTS='+n+'/'+n);
