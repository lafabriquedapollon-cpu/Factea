import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {appendDocumentaryCandidate,parseDocumentaryRegistry,documentaryPreflight,historicalDocumentaryCandidate,verifyDocumentarySourceBytes} from '../labs/smart-calculator-l10/fiscal-documentary.mjs';
import {assumption} from '../src/domain/smartCalculator/fiscal.ts';
const docs=[Buffer.from('Fictitious source A — NOT legislation'),Buffer.from('Fictitious source B — NOT legislation')];
const scope={jurisdiction:'MA',kind:'IMPORT_DUTY',product:'1234567890',origin:'XX',regime:'FICTITIOUS',basis:'FICTITIOUS',currencyPair:null};
const c={id:'dev',revision:1,scope,value:'0.123',effectiveFrom:'2026-01-01',effectiveThrough:'2026-12-31',checkedOn:'2026-01-01',reviewBy:'2026-06-30',sources:docs.map((b,i)=>({authority:'FICTIONAL_'+i,reference:'FICTIONAL',edition:'DEV',locator:'NONE',sha256:createHash('sha256').update(b).digest('hex')})),requiredEvidence:['classification','origin','declaration'],method:'Fictitious arithmetic only',status:'DOCUMENTARY_CANDIDATE'};
const empty={version:1,candidates:[]},r=appendDocumentaryCandidate(empty,c);
const q={scope,eventDate:'2026-03-01',observedOn:'2026-03-02',evidenceIds:c.requiredEvidence};
const pre=(change={},registry=r)=>documentaryPreflight(registry,{...q,...change});
test('SC fiscal documentary candidates cannot select rates or enter manual calculation',()=>{
 const p=pre();assert.equal(p.reason,'DOCUMENTARY_CANDIDATE_ONLY');assert.equal(p.usableRate,null);assert.equal(p.status,'HOLD');assert.equal(p.execution,'DISABLED');
 assert.throws(()=>assumption({kind:'DOCUMENTARY_CANDIDATE',id:'dev',value:'0.123',validFrom:'2026-01-01',validThrough:'2026-12-31',evidence:'Fictional',reviewId:'dev'},'2026-03-02'),/RULE_NOT_ADMITTED/);
 assert.throws(()=>appendDocumentaryCandidate(empty,{...c,status:'APPROVED'}),/STATUS/);
});
test('SC fiscal documentary exact scope, evidence and dates fail closed',()=>{
 for(const [change,reason] of [[{scope:{...scope,jurisdiction:'FR'}},'NO_EXACT_SCOPE'],[{scope:{...scope,origin:'YY'}},'NO_EXACT_SCOPE'],[{scope:{...scope,regime:'OTHER'}},'NO_EXACT_SCOPE'],[{scope:{...scope,basis:'OTHER'}},'NO_EXACT_SCOPE'],[{evidenceIds:['origin']},'MISSING_EVIDENCE'],[{observedOn:'2026-07-01'},'REVIEW_EXPIRED'],[{eventDate:'2025-12-31'},'NO_EFFECTIVE_CANDIDATE'],[{eventDate:'2026-03-03'},'FUTURE_EVENT']]){const p=pre(change);assert.equal(p.reason,reason);assert.equal(p.usableRate,null);}
 assert.equal(pre({},empty).reason,'NO_EXACT_SCOPE');
});
test('SC fiscal documentary verifies exact source bytes but not authority',()=>{
 const p=verifyDocumentarySourceBytes(c,docs);assert.equal(p.status,'BYTES_MATCH_ONLY');assert.equal(p.authorityVerified,false);assert.equal(p.admission,'HOLD');
 assert.throws(()=>verifyDocumentarySourceBytes(c,[docs[0],Buffer.from('edited')]),/SOURCE_MISMATCH/);
 assert.throws(()=>verifyDocumentarySourceBytes(c,[docs[0]]),/SOURCE_FILES/);
 assert.throws(()=>appendDocumentaryCandidate(empty,{...c,sources:[c.sources[0],c.sources[0]]}),/SOURCES/);
 assert.throws(()=>appendDocumentaryCandidate(empty,{...c,sources:c.sources.map(s=>({...s,authority:'same'}))}),/SOURCES/);
});
test('SC fiscal documentary append preserves exact previous revision and rejects forks',()=>{
 const before=JSON.stringify(r),next={...c,revision:2,checkedOn:'2026-02-01',value:'0.456'},after=appendDocumentaryCandidate(r,next);
 assert.equal(JSON.stringify(r),before);assert.equal(historicalDocumentaryCandidate(after,'dev',1).candidate.value,'0.123');assert.equal(historicalDocumentaryCandidate(after,'dev',2).candidate.value,'0.456');
 assert.deepEqual(pre({},after).candidates,[{id:'dev',revision:2}]);assert.throws(()=>appendDocumentaryCandidate(after,next),/HISTORY/);
 assert.throws(()=>appendDocumentaryCandidate(r,{...next,scope:{...scope,origin:'YY'}}),/HISTORY/);
 assert.throws(()=>appendDocumentaryCandidate(r,{...next,checkedOn:'2025-12-31'}),/HISTORY/);
});
test('SC fiscal documentary overlapping candidate identities abstain even if same value',()=>{
 const conflict=appendDocumentaryCandidate(r,{...c,id:'other'});
 assert.equal(pre({},conflict).reason,'CONFLICT');
 const future=appendDocumentaryCandidate(r,{...c,id:'later',effectiveFrom:'2027-01-01',effectiveThrough:null});
 assert.equal(pre({},future).reason,'DOCUMENTARY_CANDIDATE_ONLY');
});
test('SC fiscal documentary exact date, fraction, product and scope validation',()=>{
 for(const patch of [{value:'-1'},{effectiveFrom:'2026-02-30'},{reviewBy:'2025-01-01'},{scope:{...scope,product:'not-a-code'}},{scope:{...scope,currencyPair:'USD/MAD'}},{requiredEvidence:['origin','origin']},{revision:2}])assert.throws(()=>appendDocumentaryCandidate(empty,{...c,...patch}));
 const vat={...c,scope:{...scope,kind:'VAT_RATE',product:'FICTITIOUS_SERVICE',origin:null},value:'1.001'};assert.throws(()=>appendDocumentaryCandidate(empty,vat),/FRACTION/);
 assert.throws(()=>parseDocumentaryRegistry({...empty,verified:true}));
});

test('SC fiscal documentary sparse evidence, exact fraction and superseded interval do not slip through',()=>{
 assert.throws(()=>verifyDocumentarySourceBytes(c,Array(2)),/SOURCE_FILES/);
 const x={...c,scope:{...scope,kind:'VAT_RATE',product:'FICTITIOUS_SERVICE',origin:null},value:'1.000000000000000000000001'};
 assert.throws(()=>appendDocumentaryCandidate(empty,x),/FRACTION/);
 const next={...c,revision:2,effectiveFrom:'2026-04-01',checkedOn:'2026-02-01'};
 const updated=appendDocumentaryCandidate(r,next);
 assert.equal(pre({},updated).reason,'HISTORICAL_REVISION_REVIEW_REQUIRED');
 assert.equal(historicalDocumentaryCandidate(updated,'dev',1).candidate.value,c.value);
 assert.equal(pre({eventDate:'2026-05-01',observedOn:'2026-05-02'},updated).reason,'DOCUMENTARY_CANDIDATE_ONLY');
});
