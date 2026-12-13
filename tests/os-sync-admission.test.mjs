import test from 'node:test';
import assert from 'node:assert/strict';
import {planAuthenticatedSyncAdmission as plan} from '../labs/os-sync-qualification/admission.mjs';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',h=n=>n.repeat(64);
const root={version:1,companyId:a,sequence:0,parentDigest:null,digest:h('a')};
const next={...root,sequence:1,parentDigest:root.digest,digest:h('b')};
test('direct authenticated successor stages with immutable CAS anchors, no mutation',()=>{
 const x=structuredClone(root),y=structuredClone(next),r=plan(a,x,y);
 assert.deepEqual(r,{kind:'STAGE_SUCCESSOR',expectedAnchor:root,candidate:next});assert.ok(Object.isFrozen(r)&&Object.isFrozen(r.expectedAnchor)&&Object.isFrozen(r.candidate));
 x.digest=h('d');y.digest=h('e');assert.equal(r.expectedAnchor.digest,root.digest);assert.equal(r.candidate.digest,next.digest);
});
test('exact replay is a no-op, including genesis',()=>{for(const x of [root,next])assert.deepEqual(plan(a,x,{...x}),{kind:'ALREADY_CURRENT'})});
test('rollback, fork and skipped generation refuse',()=>{
 for(const [anchor,candidate] of [[next,root],[next,{...next,digest:h('c')}],[root,{...next,sequence:2}],[root,{...next,parentDigest:h('c')}],[next,{...next,parentDigest:h('c')}],[root,{...next,digest:root.digest}]])assert.throws(()=>plan(a,anchor,candidate));
});
test('scope is independently fixed, neither side may substitute another company',()=>{
 for(const [expected,anchor,candidate] of [[b,root,next],[a,{...root,companyId:b},next],[a,root,{...next,companyId:b}]])assert.throws(()=>plan(expected,anchor,candidate));
});
test('no implicit bootstrap, malformed version or unrecognized metadata',()=>{
 assert.throws(()=>plan(a,null,root));assert.throws(()=>plan(a,undefined,next));
 for(const c of [{...next,version:2},{...next,actorId:a},{...next,digest:'invalid'},{...next,sequence:-1},{...next,sequence:1.5},{...next,parentDigest:null},{...root,parentDigest:h('b')},[],null])assert.throws(()=>plan(a,root,c));
});
test('sequence exhaustion never wraps or permits a further generation',()=>{
 const max={...next,sequence:Number.MAX_SAFE_INTEGER};assert.deepEqual(plan(a,max,{...max}),{kind:'ALREADY_CURRENT'});
 assert.throws(()=>plan(a,max,{...next,sequence:Number.MAX_SAFE_INTEGER+1,parentDigest:max.digest,digest:h('c')}));
});
