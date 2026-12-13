import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync,copyFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {LabSyncPublisher,signLabPublication} from '../labs/os-sync-qualification/publisher.mjs';
import {sealSyncLabEnvelope,openSyncLabEnvelope} from '../labs/os-sync-qualification/envelope.mjs';
import {LabSyncEpochRegistry} from '../labs/os-sync-qualification/epochs.mjs';
import {LabSyncOutbox} from '../labs/os-sync-qualification/outbox.mjs';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
const data=Buffer.from('SYNTHETIC ONLY private content'),key=()=>generateKeyPairSync('ed25519');
function fixture(t){
 const directory=mkdtempSync(join(tmpdir(),'factea-sync-publisher-')),roots=[randomBytes(32),randomBytes(32)],writers=[key(),key()],scope=(epoch=1,companyId=a)=>({companyId,epoch,rootKey:roots[epoch-1]});
 const initialWire=sealSyncLabEnvelope(scope(),{companyId:a,sequence:0,parentDigest:null},data),initialAnchor=openSyncLabEnvelope(scope(),initialWire).metadata;
 const options={directory,companyId:a};
 const p=new LabSyncPublisher({...options,create:true,initialWire,initialAnchor,writerPublicKey:writers[0].publicKey});
 t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const make=(anchor=initialAnchor,epoch=1,companyId=a,payload=data)=>sealSyncLabEnvelope(scope(epoch,companyId),{companyId,sequence:anchor.sequence+1,parentDigest:anchor.digest},payload);
 const publish=(p,w,anchor=initialAnchor,writer=writers[0])=>p.publish(a,anchor.digest,w,signLabPublication(writer.privateKey,anchor.digest,w));
 return {directory,roots,writers,scope,initialWire,initialAnchor,p,options,make,publish,reopen:approvedCheckpoint=>new LabSyncPublisher({...options,approvedCheckpoint})};
}
test('authorized writer signs exact wire, durable CAS and exact replay only',t=>{
 const s=fixture(t),p=s.p;try{
 const w=s.make(),r=s.publish(p,w);assert.equal(r.kind,'COMMITTED');assert.equal(r.checkpoint.anchor.sequence,1);
 assert.deepEqual(p.read(a),w);assert.deepEqual(s.publish(p,w),{kind:'ALREADY_CURRENT',checkpoint:r.checkpoint});
 assert.throws(()=>s.publish(p,s.make()));assert.throws(()=>p.read(b));assert.equal(readFileSync(join(s.directory,'publisher.sqlite')).includes(data),false);
 }finally{p.close()}
});
test('holder of encryption root without writer signature cannot publish; tamper and wrong scope refused',t=>{
 const s=fixture(t),p=s.p;try{
 const cp=p.checkpointFromHarness(),w=s.make(),sig=signLabPublication(s.writers[0].privateKey,s.initialAnchor.digest,w);
 assert.throws(()=>s.publish(p,w,s.initialAnchor,key()));assert.throws(()=>p.publish(a,s.initialAnchor.digest,w,Buffer.alloc(64)));
 const altered=Buffer.from(w);altered[altered.length-1]^=1;
 assert.throws(()=>p.publish(a,s.initialAnchor.digest,altered,sig));
 assert.throws(()=>p.publish(b,s.initialAnchor.digest,w,sig));assert.throws(()=>s.publish(p,s.make(s.initialAnchor,1,b)));
 assert.deepEqual(p.checkpointFromHarness(),cp);assert.deepEqual(p.read(a),s.initialWire);
 }finally{p.close()}
});
test('rotation and publication serialized on same authority DB; old writer and epoch cannot publish',t=>{
 const s=fixture(t),p=s.p;const cp=p.checkpointFromHarness(),q=s.reopen(cp);try{
 const old=s.make(),next=p.rotateFromHarness(cp,s.writers[1].publicKey);assert.equal(next.activeEpoch,2);
 assert.throws(()=>s.publish(q,old));assert.throws(()=>s.publish(q,old,s.initialAnchor,s.writers[1]));
 const w=s.make(s.initialAnchor,2);assert.throws(()=>s.publish(q,w));
 const r=s.publish(q,w,s.initialAnchor,s.writers[1]);assert.equal(r.kind,'COMMITTED');
 assert.throws(()=>p.rotateFromHarness(cp,key().publicKey));assert.throws(()=>p.rotateFromHarness(r.checkpoint,s.writers[0].publicKey));assert.deepEqual(p.checkpointFromHarness(),r.checkpoint);
 }finally{q.close();p.close()}
});
test('publication before rotation wins; stale rotation fails and head preserved when explicitly retried',t=>{
 const s=fixture(t),p=s.p;try{
 const cp=p.checkpointFromHarness(),w=s.make(),r=s.publish(p,w);
 assert.throws(()=>p.rotateFromHarness(cp,s.writers[1].publicKey));
 const next=p.rotateFromHarness(r.checkpoint,s.writers[1].publicKey);assert.deepEqual(next.anchor,r.checkpoint.anchor);
 const second=s.make(next.anchor,2);assert.equal(s.publish(p,second,next.anchor,s.writers[1]).checkpoint.anchor.sequence,2);
 }finally{p.close()}
});
test('restart with separately supplied latest checkpoint; copied old authority file refused',t=>{
 const s=fixture(t),p=s.p,old=p.checkpointFromHarness();p.close();
 const file=join(s.directory,'publisher.sqlite'),copy=join(s.directory,'old.sqlite');copyFileSync(file,copy);
 const q=s.reopen(old);const r=s.publish(q,s.make());q.close();
 assert.throws(()=>s.reopen(old));assert.throws(()=>s.reopen(undefined));
 const z=s.reopen(r.checkpoint);try{assert.deepEqual(z.checkpointFromHarness(),r.checkpoint)}finally{z.close()}
 copyFileSync(copy,file);assert.throws(()=>s.reopen(r.checkpoint));
});
test('two connections cannot publish two competing successors',t=>{
 const s=fixture(t),p=s.p,q=s.reopen(p.checkpointFromHarness());try{
 const w1=s.make(),w2=s.make(),r=s.publish(p,w1);assert.throws(()=>s.publish(q,w2));assert.deepEqual(q.checkpointFromHarness(),r.checkpoint);
 }finally{q.close();p.close()}
});
test('integrated encrypted outbox uses signed authority CAS; lost ACK resumes same ciphertext',t=>{
 const s=fixture(t),p=s.p,ed=mkdtempSync(join(tmpdir(),'factea-sync-epoch-')),od=mkdtempSync(join(tmpdir(),'factea-sync-outbox-'));
 const epochs=new LabSyncEpochRegistry({directory:ed,companyId:a,keyProvider:(company,e)=>company===a?s.roots[e-1]:undefined,create:true});
 let o;
 try{
 const next=epochs.seal(epochs.checkpointFromHarness(),{companyId:a,sequence:1,parentDigest:s.initialAnchor.digest},data);
 const options={directory:od,companyId:a,epochs,approvedAnchor:s.initialAnchor,approvedEpoch:next.checkpoint};
 o=new LabSyncOutbox({...options,create:true,initialWire:s.initialWire});o.prepare(s.initialAnchor,next.checkpoint,next.wire);
 let calls=0;const relay={read:c=>p.read(c),cas:(c,d,w)=>{calls++;p.publish(c,d,w,signLabPublication(s.writers[0].privateKey,d,w));throw Error('ACK lost')}};
 assert.throws(()=>o.publish(s.initialAnchor,next.checkpoint,relay));o.close();o=undefined;
 o=new LabSyncOutbox(options);const h=o.publish(s.initialAnchor,next.checkpoint,relay);
 assert.equal(calls,1);assert.deepEqual(h,p.checkpointFromHarness().anchor);assert.deepEqual(p.read(a),next.wire);
 }finally{o?.close();epochs.close();p.close();rmSync(ed,{recursive:true,force:true});rmSync(od,{recursive:true,force:true})}
});
