import test from 'node:test';import assert from 'node:assert/strict';
import {OS_MODULE_IDS} from '../src/domain/osModuleRegistry.ts';
import {CANDIDATE_COMMAND_IDS,candidateRequirements} from '../src/domain/osCompanyCommandPolicy.ts';
import {initializeCompanyPolicy,changeCompanyPolicy} from '../src/domain/osCompanyPermissions.ts';
import {labCommandClassification as classify,evaluateLabCommand as decide} from '../labs/os-license-qualification/command-map.mjs';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',owner='33333333-3333-4333-8333-333333333333',member='44444444-4444-4444-8444-444444444444',installationId='55555555-5555-4555-8555-555555555555',at='2026-12-13T00:00:00.000Z',start=Date.parse(at),end=start+30*86400000;
const base=initializeCompanyPolicy(a,owner,at);
const ctx=(p,actorId=owner)=>({companyId:a,actorId,revision:p.revision});
const grant=(module,...actions)=>({module,actions:['READ',...actions]});
const policy=(...grants)=>changeCompanyPolicy(base,a,owner,0,{kind:'SET_GRANTS',subject:member,grants},at,true);
const catalogue=Object.fromEntries(OS_MODULE_IDS.map(m=>[m,['stock','projects','smart-calculator','assistant'].includes(m)?'PREMIUM':'FREE']));
const claims=(modules)=>({version:1,installationId,kind:'TRIAL',modules,startsAt:start,expiresAt:end});
const req={policy:base,context:ctx(base),safetyAllowed:true,existingDataOnly:true,approvedCatalogue:catalogue,installationId,trustedNow:start};
const run=(command,patch={})=>decide({...req,command,...patch});
test('every candidate command is classified exactly once; unknown and raw commands denied',()=>{
 assert.equal(CANDIDATE_COMMAND_IDS.length,51);
 for(const id of CANDIDATE_COMMAND_IDS){const c=classify(id);assert.ok(c);assert.ok(Object.isFrozen(c));if(c.modules){assert.ok(Object.isFrozen(c.modules));assert.ok(c.modules.length);if(id==='assistant.summary')assert.ok(candidateRequirements(id).every(r=>r.action==='READ'));else assert.ok(candidateRequirements(id).some(r=>r.action==='WRITE'));assert.ok(c.modules.every(m=>OS_MODULE_IDS.includes(m)))}}
 for(const command of ['__proto__','constructor','getAll','transaction','automations.run','company.rescue',null,{}]){assert.equal(classify(command),null);assert.deepEqual(run(command),{allowed:false,reason:'UNKNOWN_COMMAND'})}
});
test('existing consultations, exports and restore remain commercially protected after expiry or missing licence',()=>{
 for(const id of CANDIDATE_COMMAND_IDS.filter(id=>['CONSULT_EXISTING','EXPORT_EXISTING','RECOVER_EXISTING'].includes(classify(id).kind))){
  assert.deepEqual(run(id,{approvedCatalogue:null,trustedNow:undefined}),{allowed:true,reason:'EXISTING_DATA_PROTECTED'});
  assert.equal(run(id,{verifiedClaims:claims(['stock']),trustedNow:end}).allowed,true);
  assert.deepEqual(run(id,{existingDataOnly:false}),{allowed:false,reason:'EXISTING_SCOPE_NOT_PROVEN'});
 }
});
test('owner and valid licence cannot bypass independent safety or authorization',()=>{
 const p=policy(grant('stock','WRITE'));
 for(const command of ['stock.read','stock.write','company.restore','company.policy']){
  assert.equal(run(command,{safetyAllowed:false,verifiedClaims:claims(['stock'])}).allowed,false);
  assert.equal(run(command,{context:{...ctx(base),companyId:b}}).allowed,false);
  assert.equal(run(command,{context:{...ctx(base),revision:1}}).allowed,false);
 }
 assert.equal(run('stock.write',{policy:p,context:ctx(p,member),verifiedClaims:claims(['stock'])}).reason,'AUTHORIZATION_DENIED');
 const q=policy(grant('stock','WRITE'),grant('contacts'),grant('commercial'));
 assert.equal(run('stock.write',{policy:q,context:ctx(q,member),verifiedClaims:claims(['stock'])}).allowed,true);
 const revoked=changeCompanyPolicy(q,a,owner,1,{kind:'REVOKE',subject:member},at,true);
 assert.equal(run('stock.read',{policy:revoked,context:ctx(revoked,member)}).allowed,false);
});
test('new premium operations deny missing, expired and other-module entitlements',()=>{
 assert.equal(run('stock.write').allowed,false);
 assert.equal(run('stock.write',{verifiedClaims:claims(['projects'])}).allowed,false);
 assert.equal(run('stock.write',{verifiedClaims:claims(['stock']),trustedNow:end}).allowed,false);
 assert.equal(run('stock.write',{verifiedClaims:claims(['stock'])}).allowed,true);
 assert.equal(run('contacts.write').allowed,true);
 assert.equal(run('assistant.summary').allowed,false);
 assert.equal(run('assistant.summary',{verifiedClaims:claims(['assistant'])}).allowed,true);
});
test('cross-module transfers check both feature entitlements; dependency reads do not impose extra charges',()=>{
 assert.equal(run('calculator.project.transfer',{verifiedClaims:claims(['smart-calculator'])}).allowed,false);
 assert.equal(run('calculator.project.transfer',{verifiedClaims:claims(['projects'])}).allowed,false);
 assert.equal(run('calculator.project.transfer',{verifiedClaims:claims(['smart-calculator','projects'])}).allowed,true);
 assert.equal(run('calculator.stock.context',{verifiedClaims:claims(['smart-calculator'])}).allowed,true);
 assert.equal(run('commercial.finalize').allowed,true);
 const p=policy(grant('commercial','WRITE'),grant('contacts','WRITE'));
 assert.equal(run('commercial.finalize',{policy:p,context:ctx(p,member)}).allowed,false);
});
test('ambiguous continuity mutations require explicit review; safety administration remains available to authorized owner',()=>{
 for(const id of ['company.settings','commercial.lifecycle.write','commercial.payment.write','commercial.version.write','commercial.pdf.archive','assistant.read'])assert.deepEqual(run(id,{verifiedClaims:claims(['stock','projects','smart-calculator','assistant'])}),{allowed:false,reason:'REVIEW_REQUIRED'});
 for(const id of ['company.policy','company.journal']){
  assert.deepEqual(run(id,{approvedCatalogue:null,trustedNow:undefined}),{allowed:true,reason:'SAFETY_ADMIN_PROTECTED'});
  assert.equal(run(id,{context:ctx(base,member)}).allowed,false);
 }
});
test('export permission and restoration safety remain independent of commercial expiry',()=>{
 const p=policy(grant('commercial'));
 assert.equal(run('commercial.pdf.export',{policy:p,context:ctx(p,member)}).allowed,false);
 const q=policy(grant('commercial','EXPORT'));
 assert.equal(run('commercial.pdf.export',{policy:q,context:ctx(q,member),trustedNow:end}).allowed,true);
 assert.equal(run('company.restore',{policy:q,context:ctx(q,member)}).allowed,false);
 assert.equal(run('company.restore',{safetyAllowed:false}).allowed,false);
});
