// Measurement only, not a change to canonical accounting rules.
// Reference: integer cents, positive amounts, whole-percent discount, half-up.
// Not a claim that existing stored documents are wrong or that half-up is a newly authorized policy.
import assert from'node:assert/strict';import{roundMoney,calculate}from'../../src/domain/finance.ts';import fs from'node:fs';
let n=0,m=0,ties=0,tieMismatch=0;const examples=[];
for(let cents=1;cents<=20000;cents++)for(const percent of [5,10,15,20,25,30,35,50,75]){
 const expected=Math.floor((cents*(100-percent)+50)/100),observed=Math.round(roundMoney((cents/100)*(1-percent/100))*100);
 const tie=cents*(100-percent)%100===50;n++;if(tie)ties++;
 if(observed!==expected){m++;if(tie)tieMismatch++;if(examples.length<20)examples.push({sourceCents:cents,percent,expected,observed})}
}
const case315=calculate({lines:[{quantity:1,unitPriceHT:350.45,vatRate:0,discountPercent:0}],globalDiscountPercent:10});
const result={scope:'integer cents 1..20000, 9 whole-percent discounts, decimal half-up reference',n,m,ties,tieMismatch,examples,case315:{expectedCents:31541,observedCents:Math.round(case315.totalHT*100)},productChanged:false};
assert.equal(n,180000);assert.equal(m,2925);assert.equal(ties,27000);assert.equal(tieMismatch,m);assert.equal(result.case315.observedCents,31540);
if(process.env.ROUNDING_PROOF)fs.writeFileSync(process.env.ROUNDING_PROOF,JSON.stringify(result,null,2));console.log('P360_ROUNDING_AUDIT',JSON.stringify(result));
