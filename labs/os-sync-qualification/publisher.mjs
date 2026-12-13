import {DatabaseSync} from 'node:sqlite';
import {createHash,createPublicKey,sign,verify,KeyObject} from 'node:crypto';
import {existsSync,lstatSync,realpathSync} from 'node:fs';
import {basename,dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {isCompanyId} from '../../src/domain/osCompanyCatalog.ts';
import {MAX_SYNC_LAB_BYTES} from './envelope.mjs';

// LAB ONLY: trusted publication authority, separate from untrusted storage and encryption roots.
// Owner operations and checkpoint freshness are trusted harness inputs, not remote API endpoints.
const APP_ID=1178681684,MAX_EPOCH=1024,HEADER=136,TAG=16;
const MAGIC=Buffer.from('FCTSYN01','ascii'),DOMAIN=Buffer.from('FACTEA/sync-lab/publication/v1\0','ascii');
const fail=()=>{throw Error('Synchronisation refusée')};
const sha=x=>createHash('sha256').update(x).digest('hex');
const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const exact=(x,k)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k;
function inspect(raw){
 if(!(raw instanceof Uint8Array)||raw.byteLength<HEADER+TAG+1||raw.byteLength>HEADER+TAG+MAX_SYNC_LAB_BYTES)fail();
 const wire=Buffer.from(raw),h=wire.subarray(0,HEADER);
 if(!h.subarray(0,8).equals(MAGIC))fail();
 const companyId=h.subarray(8,44).toString('latin1'),epoch=h.readUInt32BE(44),seq=h.readBigUInt64BE(48),parent=h.subarray(56,88).toString('hex'),size=h.readUInt32BE(132);
 if(!isCompanyId(companyId)||epoch<1||epoch>MAX_EPOCH||seq>BigInt(Number.MAX_SAFE_INTEGER)||size<1||size>MAX_SYNC_LAB_BYTES||wire.length!==HEADER+size+TAG)fail();
 const sequence=Number(seq);
 if(sequence===0&&parent!=='0'.repeat(64))fail();
 const digest=sha(wire),parentDigest=sequence===0?null:parent;
 if(parentDigest===digest)fail();
 return {wire,epoch,anchor:{version:1,companyId,sequence,parentDigest,digest}};
}
function approvedAnchor(a,companyId){
 if(!exact(a,'companyId,digest,parentDigest,sequence,version')||a.version!==1||a.companyId!==companyId||!Number.isSafeInteger(a.sequence)||a.sequence<0||!hex(a.digest)||!(a.sequence===0?a.parentDigest===null:hex(a.parentDigest)&&a.parentDigest!==a.digest))fail();
 return {version:1,companyId,sequence:a.sequence,parentDigest:a.parentDigest,digest:a.digest};
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function publicBytes(key){
 if(!(key instanceof KeyObject)||key.type!=='public'||key.asymmetricKeyType!=='ed25519')fail();
 return Buffer.from(key.export({format:'der',type:'spki'}));
}
function parsePublic(raw){
 if(!(raw instanceof Uint8Array)||raw.byteLength!==44)fail();
 const owned=Buffer.from(raw),key=createPublicKey({key:owned,format:'der',type:'spki'});
 if(!publicBytes(key).equals(owned))fail();return key;
}
function message(expectedDigest,object){
 if(!hex(expectedDigest)||object.anchor.sequence===0||object.anchor.parentDigest!==expectedDigest)fail();
 // Both digests have a fixed binary width; exact wire binds tenant, epoch and sequence.
 return Buffer.concat([DOMAIN,Buffer.from(expectedDigest,'hex'),Buffer.from(object.anchor.digest,'hex')]);
}
export function signLabPublication(privateKey,expectedDigest,raw){
 if(!(privateKey instanceof KeyObject)||privateKey.type!=='private'||privateKey.asymmetricKeyType!=='ed25519')fail();
 return sign(null,message(expectedDigest,inspect(raw)),privateKey);
}
const schema=`CREATE TABLE head(id INTEGER PRIMARY KEY CHECK(id=1), company TEXT NOT NULL, wire BLOB NOT NULL) STRICT;
 CREATE TABLE writers(epoch INTEGER PRIMARY KEY CHECK(epoch BETWEEN 1 AND 1024), public_key BLOB NOT NULL UNIQUE) STRICT;
 CREATE TRIGGER writer_no_delete BEFORE DELETE ON writers BEGIN SELECT RAISE(ABORT,'immutable'); END;
 CREATE TRIGGER writer_no_update BEFORE UPDATE ON writers BEGIN SELECT RAISE(ABORT,'immutable'); END;`;
const schemaRows=db=>JSON.stringify(db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all());
function pathFor(directory,create){
 if(typeof directory!=='string'||!/^factea-sync-publisher-[A-Za-z0-9]{6}$/.test(basename(directory))||lstatSync(directory).isSymbolicLink()||dirname(realpathSync(directory))!==realpathSync(tmpdir()))fail();
 const p=join(realpathSync(directory),'publisher.sqlite');
 if(create?existsSync(p):(!existsSync(p)||!lstatSync(p).isFile()||lstatSync(p).isSymbolicLink()))fail();
 return p;
}
function checkpointMatches(a,b){
 return exact(b,'activeEpoch,anchor,companyId,stateDigest,version')&&b.version===a.version&&b.companyId===a.companyId&&b.activeEpoch===a.activeEpoch&&b.stateDigest===a.stateDigest&&same(a.anchor,approvedAnchor(b.anchor,a.companyId));
}
export class LabSyncPublisher{
 #db;#company;
 constructor({directory,companyId,create=false,approvedCheckpoint,initialWire,initialAnchor,writerPublicKey}){
  if(!isCompanyId(companyId)||typeof create!=='boolean'||(create?approvedCheckpoint!==undefined:(initialWire!==undefined||initialAnchor!==undefined||writerPublicKey!==undefined)))fail();
  this.#company=companyId;this.#db=new DatabaseSync(pathFor(directory,create));
  try{
   this.#db.exec('PRAGMA busy_timeout=5000;PRAGMA synchronous=FULL;PRAGMA trusted_schema=OFF;');
   if(this.#db.prepare('PRAGMA journal_mode=DELETE').get().journal_mode!=='delete')fail();
   if(create){
    const object=inspect(initialWire),a=approvedAnchor(initialAnchor,companyId),pub=publicBytes(writerPublicKey);
    if(object.epoch!==1||a.sequence!==0||!same(object.anchor,a))fail();
    this.#tx(()=>{
     this.#db.exec(schema+'PRAGMA application_id='+APP_ID+';PRAGMA user_version=1;');
     this.#db.prepare('INSERT INTO head VALUES(1,?,?)').run(companyId,object.wire);
     this.#db.prepare('INSERT INTO writers VALUES(1,?)').run(pub);
    });
   }
   const reference=new DatabaseSync(':memory:');
   try{reference.exec(schema);if(schemaRows(reference)!==schemaRows(this.#db))fail()}finally{reference.close()}
   if(this.#db.prepare('PRAGMA application_id').get().application_id!==APP_ID||this.#db.prepare('PRAGMA user_version').get().user_version!==1||this.#db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')fail();
   this.#tx(()=>{const s=this.#state();if(!create&&!checkpointMatches(s.checkpoint,approvedCheckpoint))fail()});
  }catch{this.#db.close();fail()}
 }
 #tx(fn){this.#db.exec('BEGIN IMMEDIATE');try{const result=fn();this.#db.exec('COMMIT');return result}catch(e){this.#db.exec('ROLLBACK');throw e}}
 #state(){
  const rows=this.#db.prepare('SELECT company,wire FROM head').all(),writers=this.#db.prepare('SELECT epoch,public_key FROM writers ORDER BY epoch').all();
  if(rows.length!==1||rows[0].company!==this.#company||!writers.length||writers.length>MAX_EPOCH)fail();
  const object=inspect(rows[0].wire),history=writers.map((r,i)=>{if(r.epoch!==i+1)fail();parsePublic(r.public_key);return {epoch:r.epoch,publicKey:Buffer.from(r.public_key).toString('hex')}});
  if(object.anchor.companyId!==this.#company||object.epoch>writers.length)fail();
  const checkpoint=Object.freeze({version:1,companyId:this.#company,activeEpoch:writers.length,anchor:Object.freeze(object.anchor),stateDigest:sha(JSON.stringify({companyId:this.#company,history,anchor:object.anchor}))});
  return {object,checkpoint,publicKey:parsePublic(writers.at(-1).public_key)};
 }
 checkpointFromHarness(){return this.#tx(()=>this.#state().checkpoint)}
 rotateFromHarness(approved,newPublicKey){
  const bytes=publicBytes(newPublicKey);
  return this.#tx(()=>{
   const s=this.#state();
   if(!checkpointMatches(s.checkpoint,approved)||s.checkpoint.activeEpoch>=MAX_EPOCH||this.#db.prepare('SELECT 1 FROM writers WHERE public_key=?').get(bytes))fail();
   this.#db.prepare('INSERT INTO writers VALUES(?,?)').run(s.checkpoint.activeEpoch+1,bytes);
   return this.#state().checkpoint;
  });
 }
 read(companyId){if(companyId!==this.#company)fail();return this.#tx(()=>this.#state().object.wire)}
 publish(companyId,expectedDigest,raw,signature){
  if(companyId!==this.#company||!(signature instanceof Uint8Array)||signature.byteLength!==64)fail();
  const object=inspect(raw),proof=Buffer.from(signature),msg=message(expectedDigest,object);
  return this.#tx(()=>{
   const s=this.#state(),a=object.anchor,current=s.object.anchor;
   // Signature, epoch and version checks and durable replacement under ONE write lock.
   if(a.companyId!==this.#company||object.epoch!==s.checkpoint.activeEpoch||!verify(null,msg,s.publicKey,proof))fail();
   if(s.object.wire.equals(object.wire))return {kind:'ALREADY_CURRENT',checkpoint:s.checkpoint};
   if(current.sequence===Number.MAX_SAFE_INTEGER||a.sequence!==current.sequence+1||expectedDigest!==current.digest)fail();
   this.#db.prepare('UPDATE head SET wire=? WHERE id=1').run(object.wire);
   return {kind:'COMMITTED',checkpoint:this.#state().checkpoint};
  });
 }
 close(){this.#db.close()}
}
