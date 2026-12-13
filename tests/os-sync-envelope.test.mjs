import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash,hkdfSync,createCipheriv,webcrypto} from 'node:crypto';
import {sealSyncLabEnvelope as seal,openSyncLabEnvelope as open,stageSyncLabEnvelope as stage,MAX_SYNC_LAB_BYTES} from '../labs/os-sync-qualification/envelope.mjs';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
const s=()=>({companyId:a,epoch:1,rootKey:randomBytes(32)});
const genesis={companyId:a,sequence:0,parentDigest:null},data=Buffer.from('FACTEA SYNTHETIC PAYLOAD — no real customer');
const refuse=fn=>assert.throws(fn,{message:'Synchronisation refusée'});
test('opaque roundtrip and SHA256 of exact authenticated wire; original input remains intact',()=>{
 const k=s(),wire=seal(k,genesis,data),r=open(k,wire);
 assert.deepEqual(r.payload,data);assert.equal(wire.includes(data),false);
 assert.deepEqual(r.metadata,{version:1,...genesis,digest:createHash('sha256').update(wire).digest('hex')});assert.ok(Object.isFrozen(r.metadata));
 assert.equal(k.rootKey.length,32);assert.equal(data.toString(),'FACTEA SYNTHETIC PAYLOAD — no real customer');
});
test('fresh independent per-envelope salt and nonce, exact replay is stable',()=>{
 const k=s(),seen=new Set();
 for(let i=0;i<64;i++){const w=seal(k,genesis,data),salt=w.subarray(88,120).toString('hex'),nonce=w.subarray(120,132).toString('hex');assert.ok(!seen.has(salt)&&!seen.has(nonce));seen.add(salt);seen.add(nonce);assert.deepEqual(open(k,w).payload,data)}
 assert.equal(seen.size,128);
});
test('wrong key, company or epoch fail closed even when root bytes reused',()=>{
 const k=s(),w=seal(k,genesis,data);
 for(const scope of [{...k,rootKey:randomBytes(32)},{...k,companyId:b},{...k,epoch:2}])refuse(()=>open(scope,w));
 const kb={...k,companyId:b},wb=seal(kb,{...genesis,companyId:b},data);
 refuse(()=>open(k,wb));refuse(()=>seal(kb,genesis,data));
 const relabel=Buffer.from(w);relabel.write(b,8,36,'ascii');refuse(()=>open(kb,relabel));
 const epoch=Buffer.from(w);epoch.writeUInt32BE(2,44);refuse(()=>open({...k,epoch:2},epoch));
});
test('all header regions, ciphertext and tag authenticated; no trailing/truncated input',()=>{
 const k=s(),w=seal(k,{...genesis,sequence:1,parentDigest:'a'.repeat(64)},data);
 for(const pos of [0,8,44,55,56,88,120,135,136,w.length-17,w.length-1]){const x=Buffer.from(w);x[pos]^=1;refuse(()=>open(k,x))}
 for(const x of [w.subarray(0,136),w.subarray(0,w.length-1),Buffer.concat([w,Buffer.from([0])])])refuse(()=>open(k,x));
});
test('strict bounds, format, safe sequence and trusted key scope',()=>{
 const k=s();
 for(const p of [Buffer.alloc(0),Buffer.alloc(MAX_SYNC_LAB_BYTES+1),'not bytes'])refuse(()=>seal(k,genesis,p));
 for(const m of [{...genesis,sequence:-1},{...genesis,sequence:1.1},{...genesis,sequence:Number.MAX_SAFE_INTEGER+1},{...genesis,parentDigest:'a'.repeat(64)},{...genesis,sequence:1},{...genesis,digest:'a'.repeat(64)}])refuse(()=>seal(k,m,data));
 for(const t of [{...k,epoch:0},{...k,epoch:0x100000000},{...k,rootKey:Buffer.alloc(31)},{...k,other:true}])refuse(()=>seal(t,genesis,data));
 const p=Buffer.alloc(MAX_SYNC_LAB_BYTES,0x6a);assert.deepEqual(open(k,seal(k,genesis,p)).payload,p);
});
test('authenticate before admission; direct successor stages, identical replay returns no payload, fork and rollback refuse',()=>{
 const k=s(),w=seal(k,genesis,data),anchor=open(k,w).metadata;
 assert.deepEqual(stage(k,anchor,w),{plan:{kind:'ALREADY_CURRENT'}});
 const m={companyId:a,sequence:1,parentDigest:anchor.digest},n=seal(k,m,data),r=stage(k,anchor,n);
 assert.equal(r.plan.kind,'STAGE_SUCCESSOR');assert.deepEqual(r.payload,data);
 const head=r.plan.candidate;assert.deepEqual(stage(k,head,n),{plan:{kind:'ALREADY_CURRENT'}});
 refuse(()=>stage(k,head,w));refuse(()=>stage(k,head,seal(k,m,data)));refuse(()=>stage(k,null,w));
 const corrupted=Buffer.from(n);corrupted[corrupted.length-1]^=1;refuse(()=>stage(k,anchor,corrupted));
});
test('RFC5869 test case 1 and AES-256-GCM known answer from NIST zero key/IV vector',()=>{
 const ikm=Buffer.alloc(22,0x0b),salt=Buffer.from('000102030405060708090a0b0c','hex'),info=Buffer.from('f0f1f2f3f4f5f6f7f8f9','hex');
 assert.equal(Buffer.from(hkdfSync('sha256',ikm,salt,info,42)).toString('hex'),'3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865');
 const c=createCipheriv('aes-256-gcm',Buffer.alloc(32),Buffer.alloc(12));assert.equal(Buffer.concat([c.update(Buffer.alloc(16)),c.final()]).toString('hex'),'cea7403d4d606b6e074ec5d3baf39d18');assert.equal(c.getAuthTag().toString('hex'),'d0d1c8a799996bf0265b98b5d48ab919');
});
test('independent WebCrypto reader verifies canonical wire and associated metadata',async()=>{
 const k=s(),w=seal(k,{...genesis,sequence:1,parentDigest:'c'.repeat(64)},data),h=w.subarray(0,136);
 const root=await webcrypto.subtle.importKey('raw',k.rootKey,'HKDF',false,['deriveKey']);
 const key=await webcrypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:h.subarray(88,120),info:Buffer.concat([Buffer.from('FACTEA/sync-lab/v1/aes-256-gcm\0','ascii'),h.subarray(8,48)])},root,{name:'AES-GCM',length:256},false,['decrypt']);
 const clear=await webcrypto.subtle.decrypt({name:'AES-GCM',iv:h.subarray(120,132),additionalData:h,tagLength:128},key,w.subarray(136));
 assert.deepEqual(Buffer.from(clear),data);
});
