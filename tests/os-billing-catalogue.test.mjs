import test from 'node:test';
import assert from 'node:assert/strict';
import {OS_MODULE_IDS} from '../src/domain/osModuleRegistry.ts';
import {parseLabBillingCatalogue as parse,labCatalogueAnchor as anchor,approveLabBillingCatalogue as approve,quoteLabOffer as quote} from '../labs/os-license-qualification/billing-catalogue.mjs';
const free=['commercial','contacts','finance','agenda'],future=['documents','automations'],premium=OS_MODULE_IDS.filter(x=>!free.includes(x)&&!future.includes(x));
const fixture=()=>({version:1,revision:1,currency:'MAD',modules:Object.fromEntries(OS_MODULE_IDS.map(m=>[m,future.includes(m)?'UNAVAILABLE':free.includes(m)?'FREE':'PREMIUM'])),trial:{days:30,modules:[...premium]},offers:[...premium.map(m=>({id:m,kind:'MODULE',modules:[m],monthlyMinor:100,annualMinor:1000})),{id:'lab-pack-craft',kind:'PACK',modules:['projects','stock'],monthlyMinor:150,annualMinor:1500}]});
test('complete closed catalogue, canonical ordering and deep immutability',()=>{
 const f=fixture(),c=parse(f),a=anchor(f);assert.equal(Object.keys(c.modules).length,13);assert.equal(c.offers.length,8);
 f.offers.reverse();f.trial.modules.reverse();f.offers.find(o=>o.kind==='PACK').modules.reverse();assert.deepEqual(anchor(f),a);
 assert.ok(Object.isFrozen(c)&&Object.isFrozen(c.modules)&&Object.isFrozen(c.trial.modules)&&Object.isFrozen(c.offers[0].modules));
 f.offers[0].monthlyMinor=9;assert.deepEqual(anchor(c),a);
});
test('both periods quote exact integer amounts; pack is exact module set and no payment proof',()=>{
 const f=fixture(),a=anchor(f),m=quote(f,a,{offerId:'lab-pack-craft',period:'MONTH'}),y=quote(f,a,{offerId:'lab-pack-craft',period:'YEAR'});
 assert.equal(m.amountMinor,150);assert.equal(y.amountMinor,1500);assert.deepEqual(m.modules,['projects','stock']);assert.equal(m.mode,'LAB_ONLY');assert.equal(m.currency,'MAD');assert.ok(Object.isFrozen(m.modules));
 for(const q of [{offerId:'missing',period:'MONTH'},{offerId:'stock',period:'WEEK'},{offerId:'__proto__',period:'YEAR'}])assert.throws(()=>quote(f,a,q));
});
test('future or free module cannot be sold or trialed; unknown modules refused',()=>{
 for(const bad of ['documents','automations','commercial','contacts','not-a-module']){
  const f=fixture();f.offers[0].modules=[bad];assert.throws(()=>parse(f));
  const g=fixture();g.trial.modules.push(bad);assert.throws(()=>parse(g));
 }
 const f=fixture();f.modules.documents='PREMIUM';assert.throws(()=>parse(f));
});
test('missing modules, partial offer coverage, duplicated ids/scopes and malformed packs refused',()=>{
 for(const mutate of [f=>delete f.modules.stock,f=>f.modules.extra='FREE',f=>f.offers.pop(),f=>f.offers.shift(),f=>f.offers.push({...f.offers[0]}),f=>f.offers.push({...f.offers[0],id:'duplicate'}),f=>f.offers.at(-1).modules=['stock'],f=>f.offers.at(-1).modules=['stock','stock']]){const f=fixture();mutate(f);assert.throws(()=>parse(f))}
});
test('integer minor units, currency, duration and closed schema enforced',()=>{
 for(const mutate of [f=>f.offers[0].monthlyMinor=0,f=>f.offers[0].monthlyMinor=1.5,f=>f.offers[0].annualMinor=Infinity,f=>f.offers[0].annualMinor=Number.MAX_SAFE_INTEGER+1,f=>f.currency='USD',f=>f.trial.days=31,f=>f.trial.modules=[],f=>f.approved=true,f=>f.offers[0].paid=true,f=>f.revision=0]){const f=fixture();mutate(f);assert.throws(()=>parse(f))}
});
test('exact approved catalogue digest binds revision and monetary terms',()=>{
 const f=fixture(),a=anchor(f);assert.deepEqual(approve(f,a),parse(f));
 const g=fixture();g.offers[0].monthlyMinor+=1;assert.throws(()=>quote(g,a,{offerId:'stock',period:'MONTH'}));
 const h=fixture();h.revision=2;assert.throws(()=>approve(h,a));assert.throws(()=>approve(f,{...a,approved:true}));
 assert.throws(()=>approve(f,null));
});
test('free dependent module cannot require a paid dependency',()=>{
 const f=fixture();f.modules.finance='PREMIUM';assert.throws(()=>parse(f));
});
