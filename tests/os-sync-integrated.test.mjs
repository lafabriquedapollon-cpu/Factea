import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,randomBytes,createHash} from 'node:crypto';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {TextDecoder} from 'node:util';
import {parseBackup} from '../src/data/backup.ts';
import {newDocument,defaultCompany} from '../src/domain/documents.ts';
import {captureIssuer} from '../src/domain/issuer.ts';
import {parseDocumentVersionBackup} from '../src/data/documentVersionBackup.ts';
import {archiveBackupWire} from '../src/data/archiveBackup.ts';
import {emptySimulationRegistry} from '../src/domain/smartCalculator/registry.ts';
import {emptyReminderRegistry} from '../src/domain/osReminderRegistry.ts';
import {upgradeV16ExtensionBackup} from '../src/data/extensionBackup.ts';
import {admitCompanyBackup} from '../src/data/companyBackup.ts';
import {decryptCompanyBackup,encryptCompanyBackup} from '../src/data/encryptedBackup.ts';
import {openSyncLabEnvelope,sealSyncLabEnvelope,stageSyncLabEnvelope,MAX_SYNC_LAB_BYTES} from '../labs/os-sync-qualification/envelope.mjs';
import {LabSyncEpochRegistry} from '../labs/os-sync-qualification/epochs.mjs';
import {LabSyncOutbox} from '../labs/os-sync-qualification/outbox.mjs';
import {LabSyncPublisher,signLabPublication} from '../labs/os-sync-qualification/publisher.mjs';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
const stamp='2026-12-03T10:00:00.000Z',at=new Date(stamp),digest=x=>createHash('sha256').update(x).digest('hex');
const password='synthetic-E4-backup-only';
const bytes=x=>Buffer.from(JSON.stringify(x),'utf8');
async function snapshot(id,companyLabel='Société fictive'){
 const company={...defaultCompany(2026),name:companyLabel,address:'Adresse de test'};
 const doc={...newDocument('FACTURE',20,'',at),date:'2026-12-03',number:'F-2026-001',status:'FINALIZED',client:'Client fictif',object:'Historique',dueDate:'2026-12-31',finalizedAt:stamp,issuerSnapshot:captureIssuer(company),lines:[{id:'l',designation:'Article fictif',unit:'Pièce',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]};
 const base=parseBackup({version:3,company,documents:[doc],clients:[],catalog:[],counters:[{key:'FACTURE:2026',last:9}],exportedAt:stamp});
 const archive=await archiveBackupWire(parseDocumentVersionBackup(base),[]);
 const core=await upgradeV16ExtensionBackup({version:16,core:{version:15,archive,simulations:emptySimulationRegistry()},reminders:emptyReminderRegistry()});
 return admitCompanyBackup({version:18,companyId:id,core},id);
}
async function fixture(t){
 const dirs=[];
 const dir=prefix=>{const d=mkdtempSync(join(tmpdir(),prefix));dirs.push(d);return d};
 const ed=dir('factea-sync-epoch-'),od=dir('factea-sync-outbox-'),pd=dir('factea-sync-publisher-');
 const roots=[randomBytes(32),randomBytes(32)],writers=[generateKeyPairSync('ed25519'),generateKeyPairSync('ed25519')];
 const scope=(epoch=1)=>({companyId:a,epoch,rootKey:roots[epoch-1]});
 const initial=await snapshot(a),payload=bytes(initial);
 assert.ok(payload.length<MAX_SYNC_LAB_BYTES);
 const epochOptions={directory:ed,companyId:a,keyProvider:(id,epoch)=>id===a?roots[epoch-1]:undefined};
 let epochs,publisher,outbox;
 t.after(()=>{outbox?.close();publisher?.close();epochs?.close();for(const d of dirs)rmSync(d,{recursive:true,force:true})});
 epochs=new LabSyncEpochRegistry({...epochOptions,create:true});
 const first=epochs.seal(epochs.checkpointFromHarness(),{companyId:a,sequence:0,parentDigest:null},payload);
 const genesis=openSyncLabEnvelope(scope(),first.wire).metadata;
 const pubOptions={directory:pd,companyId:a};
 publisher=new LabSyncPublisher({...pubOptions,create:true,initialWire:first.wire,initialAnchor:genesis,writerPublicKey:writers[0].publicKey});
 const outOptions={directory:od,companyId:a};
 outbox=new LabSyncOutbox({...outOptions,epochs,create:true,approvedAnchor:genesis,approvedEpoch:first.checkpoint,initialWire:first.wire});
 const seal=(anchor,body)=>epochs.seal(epochs.checkpointFromHarness(),{companyId:a,sequence:anchor.sequence+1,parentDigest:anchor.digest},body);
 const relay=writer=>({read:id=>publisher.read(id),cas:(id,d,w)=>publisher.publish(id,d,w,signLabPublication(writers[writer-1].privateKey,d,w))});
 return {initial,payload,first,genesis,scope,roots,writers,seal,relay,dirs,dir,get epochs(){return epochs},get publisher(){return publisher},get outbox(){return outbox},
  restart:(anchor,ec,pc)=>{outbox.close();outbox=undefined;publisher.close();publisher=undefined;epochs.close();epochs=undefined;epochs=new LabSyncEpochRegistry({...epochOptions,approvedCheckpoint:ec});publisher=new LabSyncPublisher({...pubOptions,approvedCheckpoint:pc});outbox=new LabSyncOutbox({...outOptions,epochs,approvedAnchor:anchor,approvedEpoch:ec})}
 };
}
// A second synthetic read-only device: independent copy of trusted anchor and key, no writer key,
// no local data replacement. Check both authority-approved head and AEAD before V18 admission.
async function receive(previous,approved,scope,wire,local){
 assert.equal(approved.activeEpoch,scope.epoch);
 const result=stageSyncLabEnvelope(scope,previous,wire);
 assert.equal(result.plan.kind,'STAGE_SUCCESSOR');
 try{
  assert.deepEqual(result.plan.candidate,approved.anchor);
  const parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(result.payload));
  const value=await admitCompanyBackup(parsed,scope.companyId);
  return {anchor:result.plan.candidate,value};
 }finally{result.payload.fill(0)}
}
test('E4 two simulated devices: V18 admission, exact invoice/counters, offline, lost ACK, durable restart',async t=>{
 const s=await fixture(t),local=structuredClone(s.initial),localHash=digest(bytes(local)),originalHash=digest(s.payload);
 const next=structuredClone(s.initial);
 // Publish another generation of the validated snapshot; no business mutation or merge.
 const valid=await admitCompanyBackup(next,a),n=s.seal(s.genesis,bytes(valid));
 const pending=s.outbox.prepare(s.genesis,n.checkpoint,n.wire),before=s.publisher.checkpointFromHarness();
 const offline={read:()=>{throw Error('offline')},cas:()=>{throw Error('must not write')}};
 assert.throws(()=>s.outbox.publish(s.genesis,n.checkpoint,offline));assert.deepEqual(s.publisher.checkpointFromHarness(),before);
 assert.deepEqual(s.outbox.inspectFromHarness(),{anchor:s.genesis,pendingDigest:pending});
 let calls=0;const relay=s.relay(1),lost={read:relay.read,cas:(...args)=>{calls++;relay.cas(...args);throw Error('ACK lost')}};
 assert.throws(()=>s.outbox.publish(s.genesis,n.checkpoint,lost));
 const committed=s.publisher.checkpointFromHarness();s.restart(s.genesis,n.checkpoint,committed);
 const head=s.outbox.publish(s.genesis,n.checkpoint,lost);assert.equal(calls,1);assert.deepEqual(head,committed.anchor);
 const received=await receive(structuredClone(s.genesis),committed,{...s.scope(),rootKey:Buffer.from(s.roots[0])},s.publisher.read(a),local);
 assert.deepEqual(received.value,valid);
 const oldDoc=parseDocumentVersionBackup(s.initial.core.core.core.archive.base).base,receivedDoc=parseDocumentVersionBackup(received.value.core.core.core.archive.base).base;
 assert.deepEqual(receivedDoc.documents,oldDoc.documents);assert.deepEqual(receivedDoc.counters,oldDoc.counters);
 assert.equal(digest(bytes(local)),localHash);assert.equal(digest(s.payload),originalHash);
 assert.deepEqual(stageSyncLabEnvelope(s.scope(),received.anchor,n.wire),{plan:{kind:'ALREADY_CURRENT'}});
 const copy=await encryptCompanyBackup(received.value,password);assert.deepEqual(await decryptCompanyBackup(copy,password),valid);
 await assert.rejects(decryptCompanyBackup(copy,'wrong password'));
 for(const d of s.dirs){const filename=d.includes('epoch-')?'epochs.sqlite':d.includes('outbox-')?'outbox.sqlite':'publisher.sqlite';assert.equal(readFileSync(join(d,filename)).includes(Buffer.from('Client fictif')),false)}
});
test('E4 conflict, tampered relay, wrong V18 partition and malformed business payload never admitted',async t=>{
 const s=await fixture(t),local=structuredClone(s.initial),original=digest(bytes(local));
 const n=s.seal(s.genesis,s.payload);s.outbox.prepare(s.genesis,n.checkpoint,n.wire);
 const head=s.outbox.publish(s.genesis,n.checkpoint,s.relay(1)),approved=s.publisher.checkpointFromHarness();
 const fork=sealSyncLabEnvelope(s.scope(),{companyId:a,sequence:1,parentDigest:s.genesis.digest},s.payload);
 await assert.rejects(receive(s.genesis,approved,s.scope(),fork,local));
 const bad=Buffer.from(n.wire);bad[bad.length-1]^=1;
 await assert.rejects(receive(s.genesis,approved,s.scope(),bad,local));
 await assert.rejects(receive(head,approved,s.scope(),s.first.wire,local));
 const wrong=await snapshot(b),body=bytes(wrong),cross=sealSyncLabEnvelope(s.scope(),{companyId:a,sequence:2,parentDigest:head.digest},body);
 // An authorized but incorrect writer can sign invalid business content. Reader still denies.
 s.publisher.publish(a,head.digest,cross,signLabPublication(s.writers[0].privateKey,head.digest,cross));
 await assert.rejects(receive(head,s.publisher.checkpointFromHarness(),s.scope(),cross,local));
 assert.equal(digest(bytes(local)),original);
 assert.deepEqual(s.outbox.inspectFromHarness(),{anchor:head,pendingDigest:null});
});
test('E4 coordinated rotation: authority first, mismatch fails closed, new writer succeeds, exact historic read',async t=>{
 const s=await fixture(t),old=s.seal(s.genesis,s.payload),before=s.publisher.checkpointFromHarness();
 const rotated=s.publisher.rotateFromHarness(before,s.writers[1].publicKey);
 assert.equal(rotated.activeEpoch,2);assert.equal(s.epochs.checkpointFromHarness().activeEpoch,1);
 assert.throws(()=>s.publisher.publish(a,s.genesis.digest,old.wire,signLabPublication(s.writers[0].privateKey,s.genesis.digest,old.wire)));
 assert.deepEqual(s.publisher.checkpointFromHarness(),rotated);
 const cp=s.epochs.rotateFromHarness(old.checkpoint),next=s.seal(s.genesis,s.payload);
 assert.equal(cp.activeEpoch,2);assert.equal(next.checkpoint.activeEpoch,2);
 s.outbox.prepare(s.genesis,next.checkpoint,next.wire);
 assert.throws(()=>s.outbox.publish(s.genesis,next.checkpoint,s.relay(1)));
 const head=s.outbox.publish(s.genesis,next.checkpoint,s.relay(2)),approved=s.publisher.checkpointFromHarness();
 assert.equal(head.sequence,1);assert.deepEqual((await receive(s.genesis,approved,s.scope(2),next.wire,s.initial)).value,s.initial);
 assert.throws(()=>openSyncLabEnvelope(s.scope(),next.wire));
 const history=s.epochs.recoverExactFromHarness(next.checkpoint,{companyId:a,epoch:1,sequence:0,digest:s.genesis.digest},s.first.wire);
 assert.deepEqual(history.payload,s.payload);history.payload.fill(0);
 assert.deepEqual(s.publisher.checkpointFromHarness(),approved);
});
test('E4 size and latency qualification of primitive wire only (1 MiB, generous CI safety budget)',()=>{
 const scope={companyId:a,epoch:1,rootKey:randomBytes(32)},metadata={companyId:a,sequence:0,parentDigest:null};
 const payload=Buffer.alloc(MAX_SYNC_LAB_BYTES,0x5a),start=performance.now(),durations=[];
 for(let i=0;i<10;i++){const t=performance.now(),wire=sealSyncLabEnvelope(scope,metadata,payload);assert.equal(wire.length,payload.length+152);assert.deepEqual(openSyncLabEnvelope(scope,wire).payload,payload);durations.push(performance.now()-t)}
 assert.throws(()=>sealSyncLabEnvelope(scope,metadata,Buffer.alloc(MAX_SYNC_LAB_BYTES+1)));
 const elapsed=performance.now()-start;assert.ok(elapsed<30000,'CI bounded 10 x 1 MiB');console.log('OS06E4_BUDGET',JSON.stringify({bytes:payload.length,roundtrips:10,maxMs:Math.round(Math.max(...durations)),totalMs:Math.round(elapsed)}));
});
