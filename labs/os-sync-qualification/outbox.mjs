import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,realpathSync} from 'node:fs';
import {basename,dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {isCompanyId} from '../../src/domain/osCompanyCatalog.ts';
import {MAX_SYNC_LAB_BYTES} from './envelope.mjs';

// Lab only: trusted local outbox and an UNTRUSTED synchronous relay adapter.
// No business snapshot is applied. Readback proves only what this relay returned.
const MAX_WIRE=MAX_SYNC_LAB_BYTES+152,APP_ID=1178681683;
const fail=()=>{throw Error('Synchronisation refusée')};
const sha=w=>createHash('sha256').update(w).digest('hex');
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const exact=(v,k)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
function wire(v){if(!(v instanceof Uint8Array)||v.byteLength<153||v.byteLength>MAX_WIRE)fail();return Buffer.from(v)}
function anchor(v,company){
 if(!exact(v,'companyId,digest,parentDigest,sequence,version')||v.version!==1||v.companyId!==company||!Number.isSafeInteger(v.sequence)||v.sequence<0||!hash(v.digest)||!(v.sequence===0?v.parentDigest===null:hash(v.parentDigest)&&v.parentDigest!==v.digest))fail();
 return {version:1,companyId:company,sequence:v.sequence,parentDigest:v.parentDigest,digest:v.digest};
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const schema=`CREATE TABLE state(id INTEGER PRIMARY KEY CHECK(id=1), company TEXT NOT NULL, anchor TEXT NOT NULL, current BLOB NOT NULL, pending BLOB, pending_digest TEXT, CHECK((pending IS NULL)=(pending_digest IS NULL))) STRICT;`;
const schemaRows=db=>JSON.stringify(db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all());
function fileFor(directory,create){
 if(typeof directory!=='string'||!/^factea-sync-outbox-[A-Za-z0-9]{6}$/.test(basename(directory))||lstatSync(directory).isSymbolicLink()||dirname(realpathSync(directory))!==realpathSync(tmpdir()))fail();
 const path=join(realpathSync(directory),'outbox.sqlite');
 if(create?existsSync(path):(!existsSync(path)||!lstatSync(path).isFile()||lstatSync(path).isSymbolicLink()))fail();
 return path;
}
export class LabSyncOutbox{
 #db;#company;#epochs;
 constructor({directory,companyId,epochs,approvedAnchor,approvedEpoch,initialWire,create=false}){
  if(!isCompanyId(companyId)||!epochs||typeof create!=='boolean'||(!create&&initialWire!==undefined))fail();
  this.#company=companyId;this.#epochs=epochs;
  const expected=anchor(approvedAnchor,companyId);
  this.#db=new DatabaseSync(fileFor(directory,create));
  try{
   this.#db.exec('PRAGMA busy_timeout=5000;PRAGMA synchronous=FULL;PRAGMA trusted_schema=OFF;');
   if(this.#db.prepare('PRAGMA journal_mode=DELETE').get().journal_mode!=='delete')fail();
   if(create){
    const w=wire(initialWire);if(sha(w)!==expected.digest)fail();
    const opened=epochs.recoverExactFromHarness(approvedEpoch,{companyId,epoch:w.readUInt32BE(44),sequence:expected.sequence,digest:expected.digest},w);
    try{if(!same(anchor(opened.metadata,companyId),expected))fail()}finally{opened.payload.fill(0)}
    this.#tx(()=>{this.#db.exec(schema+'PRAGMA application_id='+APP_ID+';PRAGMA user_version=1;');this.#db.prepare('INSERT INTO state VALUES(1,?,?,?,NULL,NULL)').run(companyId,JSON.stringify(expected),w)});
   }
   const reference=new DatabaseSync(':memory:');
   try{reference.exec(schema);if(schemaRows(reference)!==schemaRows(this.#db))fail()}finally{reference.close()}
   if(this.#db.prepare('PRAGMA application_id').get().application_id!==APP_ID||this.#db.prepare('PRAGMA user_version').get().user_version!==1||this.#db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')fail();
   this.#tx(()=>{const s=this.#state();if(!same(s.anchor,expected))fail();if(!same(epochs.checkpointFromHarness(),approvedEpoch))fail()});
  }catch{this.#db.close();fail()}
 }
 #tx(fn){this.#db.exec('BEGIN IMMEDIATE');try{const r=fn();this.#db.exec('COMMIT');return r}catch(e){this.#db.exec('ROLLBACK');throw e}}
 #state(){
  const rows=this.#db.prepare('SELECT * FROM state').all();if(rows.length!==1||rows[0].company!==this.#company)fail();
  const r=rows[0],a=anchor(JSON.parse(r.anchor),this.#company),current=wire(r.current);
  if(sha(current)!==a.digest)fail();
  const pending=r.pending===null?null:wire(r.pending);
  if(pending===null?r.pending_digest!==null:sha(pending)!==r.pending_digest)fail();
  return {anchor:a,current,pending,pendingDigest:r.pending_digest};
 }
 #expect(expected){const s=this.#state();if(!same(s.anchor,anchor(expected,this.#company)))fail();return s}
 #candidate(epoch,a,w){
  const staged=this.#epochs.stage(epoch,a,w);
  if(staged.plan.kind!=='STAGE_SUCCESSOR')fail();
  try{return anchor(staged.plan.candidate,this.#company)}finally{staged.payload.fill(0)}
 }
 inspectFromHarness(){return this.#tx(()=>{const s=this.#state();return {anchor:s.anchor,pendingDigest:s.pendingDigest}})}
 prepare(expected,approvedEpoch,candidate){
  const w=wire(candidate);
  return this.#tx(()=>{
   const s=this.#expect(expected),c=this.#candidate(approvedEpoch,s.anchor,w);
   if(s.pending!==null){if(!s.pending.equals(w))fail();return c.digest}
   this.#db.prepare('UPDATE state SET pending=?,pending_digest=? WHERE id=1').run(w,c.digest);return c.digest;
  });
 }
 publish(expected,approvedEpoch,relay){
  if(!relay||typeof relay.read!=='function'||typeof relay.cas!=='function')fail();
  const s=this.#tx(()=>this.#expect(expected));
  if(s.pending===null)fail();
  const c=this.#candidate(approvedEpoch,s.anchor,s.pending);
  // The relay cannot authenticate a response. Only exact bytes are accepted.
  const before=wire(relay.read(this.#company));
  if(!before.equals(s.pending)){
   if(!before.equals(s.current))fail();
   // The acknowledgement is deliberately ignored, even when it says success.
   relay.cas(this.#company,s.anchor.digest,Buffer.from(s.pending));
  }
  const after=wire(relay.read(this.#company));
  if(!after.equals(s.pending))fail();
  return this.#tx(()=>{
   const latest=this.#expect(expected);
   if(latest.pending===null||!latest.pending.equals(s.pending))fail();
   const validated=this.#candidate(approvedEpoch,latest.anchor,after);
   if(!same(c,validated))fail();
   this.#db.prepare('UPDATE state SET anchor=?,current=?,pending=NULL,pending_digest=NULL WHERE id=1').run(JSON.stringify(validated),after);
   return Object.freeze(validated);
  });
 }
 close(){this.#db.close()}
}
// Honest reference relay for deterministic fault injection, not production authority.
export class LabMemoryRelay{
 #objects=new Map();
 seed(company,initial){if(!isCompanyId(company)||this.#objects.has(company))fail();this.#objects.set(company,wire(initial))}
 read(company){const w=this.#objects.get(company);if(!w)fail();return Buffer.from(w)}
 cas(company,expectedDigest,candidate){
  const old=this.read(company),next=wire(candidate);
  if(sha(old)!==expectedDigest)return false;
  this.#objects.set(company,next);return true;
 }
}
