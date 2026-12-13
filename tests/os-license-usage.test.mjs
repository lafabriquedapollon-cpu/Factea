import test from 'node:test';
import assert from 'node:assert/strict';
import {OS_MODULE_IDS} from '../src/domain/osModuleRegistry.ts';
import {evaluateLabUsage as evaluate} from '../labs/os-license-qualification/usage.mjs';
const installationId='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',start=Date.parse('2026-12-13T00:00:00.000Z'),end=start+30*86400000;
// Synthetic classification ONLY. Product free/premium perimeter not decided.
const approvedCatalogue=Object.fromEntries(OS_MODULE_IDS.map(m=>[m,m==='stock'||m==='projects'?'PREMIUM':'FREE']));
const verifiedClaims={version:1,installationId,kind:'TRIAL',modules:['stock'],startsAt:start,expiresAt:end};
const request={module:'stock',action:'USE_MODULE',approvedCatalogue,installationId,verifiedClaims,trustedNow:start};
const decision=(patch,allowed,reason)=>assert.deepEqual(evaluate({...request,...patch}),{allowed,reason});
test('existing data access remains commercially allowed even with missing or expired licence and untrusted clock',()=>{
 for(const action of ['CONSULT_EXISTING','EXPORT_EXISTING','RECOVER_EXISTING'])for(const claims of [undefined,null,{...verifiedClaims,expiresAt:start}])decision({action,verifiedClaims:claims,approvedCatalogue:null,trustedNow:undefined},true,'EXISTING_DATA_PROTECTED');
});
test('free classification requires explicit complete catalogue; no implicit premium grants',()=>{
 decision({module:'commercial',verifiedClaims:undefined},true,'FREE');
 decision({approvedCatalogue:null},false,'CATALOGUE_UNAPPROVED');
 decision({approvedCatalogue:{stock:'PREMIUM'}},false,'CATALOGUE_UNAPPROVED');
 decision({approvedCatalogue:{...approvedCatalogue,unknown:'FREE'}},false,'CATALOGUE_UNAPPROVED');
 decision({module:'projects'},false,'NOT_ENTITLED');
});
test('trial exactly 30 UTC days, start inclusive, expiry exclusive',()=>{
 decision({trustedNow:start-1},false,'NOT_STARTED');
 decision({trustedNow:start},true,'ENTITLED');
 decision({trustedNow:end-1},true,'ENTITLED');
 decision({trustedNow:end},false,'EXPIRED');
 decision({verifiedClaims:{...verifiedClaims,expiresAt:end+1}},false,'UNVERIFIED_OR_INVALID');
});
test('subscription uses signed interval, no guessed monthly/yearly duration or auto-renewal',()=>{
 const claims={...verifiedClaims,kind:'SUBSCRIPTION',expiresAt:start+86400000};
 decision({verifiedClaims:claims,trustedNow:start+1},true,'ENTITLED');
 decision({verifiedClaims:claims,trustedNow:claims.expiresAt},false,'EXPIRED');
});
test('strict verified claims, installation binding, time and unknown commands deny premium use',()=>{
 for(const claims of [undefined,{...verifiedClaims,installationId:other},{...verifiedClaims,modules:['stock','stock']},{...verifiedClaims,modules:['unknown']},{...verifiedClaims,modules:['commercial']},{...verifiedClaims,extra:true},{...verifiedClaims,version:2},{...verifiedClaims,startsAt:NaN}])decision({verifiedClaims:claims},false,'UNVERIFIED_OR_INVALID');
 decision({installationId:other},false,'UNVERIFIED_OR_INVALID');
 for(const trustedNow of [undefined,NaN,-1,Infinity,'2026-12-13'])decision({trustedNow},false,'TIME_UNTRUSTED');
 decision({module:'unknown'},false,'UNKNOWN_REQUEST');decision({action:'DELETE'},false,'UNKNOWN_REQUEST');
});
test('decision is immutable and never modifies catalogue or claims',()=>{
 const before=structuredClone(request),r=evaluate(request);assert.ok(Object.isFrozen(r));assert.deepEqual(request,before);
});
