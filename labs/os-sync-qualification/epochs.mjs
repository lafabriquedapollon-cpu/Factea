import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,realpathSync} from 'node:fs';
import {basename,dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {isCompanyId} from '../../src/domain/osCompanyCatalog.ts';
import {sealSyncLabEnvelope,openSyncLabEnvelope,stageSyncLabEnvelope} from './envelope.mjs';

// Lab-only durable usage/epoch registry. Secret provider and independent checkpoint are harness inputs.
export const EPOCH_LAB_LIMIT=1024;
const APP_ID=1178681682;
const fail=()=>{throw Error('Synchronisation refusée')};
const hash=v=>createHash('sha256').update(v).digest('hex');
const validHash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const exact=(v,k)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const schema=`CREATE TABLE scope(company TEXT PRIMARY KEY) STRICT;
 CREATE TABLE epochs(epoch INTEGER PRIMARY KEY CHECK(epoch BETWEEN 1 AND 4294967295), commitment TEXT NOT NULL UNIQUE, used INTEGER NOT NULL CHECK(used BETWEEN 0 AND 1024)) STRICT;
 CREATE TRIGGER epoch_no_delete BEFORE DELETE ON epochs BEGIN SELECT RAISE(ABORT,'append only'); END;
 CREATE TRIGGER epoch_guard BEFORE UPDATE ON epochs WHEN NEW.epoch<>OLD.epoch OR NEW.commitment<>OLD.commitment OR NEW.used<>OLD.used+1 OR OLD.epoch<>(SELECT max(epoch) FROM epochs) BEGIN SELECT RAISE(ABORT,'invalid change'); END;
 CREATE TRIGGER scope_no_update BEFORE UPDATE ON scope BEGIN SELECT RAISE(ABORT,'immutable'); END;
 CREATE TRIGGER scope_no_delete BEFORE DELETE ON scope BEGIN SELECT RAISE(ABORT,'immutable'); END;`;
const schemaRows=db=>JSON.stringify(db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all());
function pathFor(dir,create){
 if(typeof dir!=='string'||!/^factea-sync-epoch-[A-Za-z0-9]{6}$/.test(basename(dir))||lstatSync(dir).isSymbolicLink()||dirname(realpathSync(dir))!==realpathSync(tmpdir()))fail();
 const file=join(realpathSync(dir),'epochs.sqlite');
 if(create?existsSync(file):(!existsSync(file)||!lstatSync(file).isFile()||lstatSync(file).isSymbolicLink()))fail();
 return file;
}
function same(a,b){return exact(b,'activeEpoch,companyId,stateDigest,used,version')&&a.version===b.version&&a.companyId===b.companyId&&a.activeEpoch===b.activeEpoch&&a.used===b.used&&a.stateDigest===b.stateDigest}
export class LabSyncEpochRegistry{
 #db;#company;#provider;
 constructor({directory,companyId,keyProvider,create=false,approvedCheckpoint}){
  if(!isCompanyId(companyId)||typeof keyProvider!=='function'||typeof create!=='boolean'||(create&&approvedCheckpoint!==undefined))fail();
  this.#company=companyId;this.#provider=keyProvider;
  this.#db=new DatabaseSync(pathFor(directory,create));
  try{
   this.#db.exec('PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;');
   if(this.#db.prepare('PRAGMA journal_mode=DELETE').get().journal_mode!=='delete')fail();
   if(create)this.#tx(()=>{
    const k=this.#key(1);try{
     this.#db.exec(schema+'PRAGMA application_id='+APP_ID+';PRAGMA user_version=1;');
     this.#db.prepare('INSERT INTO scope VALUES(?)').run(companyId);
     this.#db.prepare('INSERT INTO epochs VALUES(1,?,0)').run(hash(k));
    }finally{k.fill(0)}
   });
   const reference=new DatabaseSync(':memory:');
   try{reference.exec(schema);if(schemaRows(reference)!==schemaRows(this.#db))fail()}finally{reference.close()}
   if(this.#db.prepare('PRAGMA application_id').get().application_id!==APP_ID||this.#db.prepare('PRAGMA user_version').get().user_version!==1||this.#db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')fail();
   this.#tx(()=>{
    const current=this.#state();if(!create&&!same(current,approvedCheckpoint))fail();
    const k=this.#checkedKey(current.activeEpoch);k.fill(0);
   });
  }catch{this.#db.close();fail()}
 }
 #tx(fn){this.#db.exec('BEGIN IMMEDIATE');try{const v=fn();this.#db.exec('COMMIT');return v}catch(e){this.#db.exec('ROLLBACK');throw e}}
 #key(epoch){const k=this.#provider(this.#company,epoch);if(!(k instanceof Uint8Array)||k.byteLength!==32)fail();return Buffer.from(k)}
 #checkedKey(epoch){
  const r=this.#db.prepare('SELECT commitment FROM epochs WHERE epoch=?').get(epoch);
  if(!r)fail();const k=this.#key(epoch);if(hash(k)!==r.commitment){k.fill(0);fail()}return k;
 }
 #state(){
  const scope=this.#db.prepare('SELECT company FROM scope').all();
  if(scope.length!==1||scope[0].company!==this.#company)fail();
  const rows=this.#db.prepare('SELECT epoch,commitment,used FROM epochs ORDER BY epoch').all();
  if(!rows.length||rows.length>1024||rows.some((r,i)=>r.epoch!==i+1||!validHash(r.commitment)||!Number.isInteger(r.used)||r.used<0||r.used>EPOCH_LAB_LIMIT))fail();
  const last=rows.at(-1);
  return Object.freeze({version:1,companyId:this.#company,activeEpoch:last.epoch,used:last.used,stateDigest:hash(JSON.stringify({companyId:this.#company,rows}))});
 }
 #expect(approved){const state=this.#state();if(!same(state,approved))fail();return state}
 checkpointFromHarness(){return this.#tx(()=>this.#state())}
 rotateFromHarness(approved){
  return this.#tx(()=>{
   const current=this.#expect(approved),epoch=current.activeEpoch+1;
   if(epoch>1024)fail();
   const old=this.#checkedKey(current.activeEpoch);old.fill(0);
   const next=this.#key(epoch);
   try{
    const commitment=hash(next);
    if(this.#db.prepare('SELECT 1 FROM epochs WHERE commitment=?').get(commitment))fail();
    this.#db.prepare('INSERT INTO epochs VALUES(?,?,0)').run(epoch,commitment);
    return this.#state();
   }finally{next.fill(0)}
  });
 }
 seal(approved,metadata,payload){
  // Reserve before crypto. A failed attempt consumes the budget; never refund or auto-reseal.
  let rootKey;
  try{
   const reservation=this.#tx(()=>{
    const current=this.#expect(approved);
    if(current.used>=EPOCH_LAB_LIMIT)fail();
    rootKey=this.#checkedKey(current.activeEpoch);
    this.#db.prepare('UPDATE epochs SET used=used+1 WHERE epoch=?').run(current.activeEpoch);
    return this.#state();
   });
   return {wire:sealSyncLabEnvelope({companyId:this.#company,epoch:reservation.activeEpoch,rootKey},metadata,payload),checkpoint:reservation};
  }finally{rootKey?.fill(0)}
 }
 stage(approved,approvedChainAnchor,wire){
  return this.#tx(()=>{
   const current=this.#expect(approved),rootKey=this.#checkedKey(current.activeEpoch);
   try{return stageSyncLabEnvelope({companyId:this.#company,epoch:current.activeEpoch,rootKey},approvedChainAnchor,wire)}finally{rootKey.fill(0)}
  });
 }
 recoverExactFromHarness(approved,historical,wire){
  // Separate read-only recovery. An independently approved exact historical digest is required.
  // Never returns a staging plan or changes the active epoch/chain.
  return this.#tx(()=>{
   const current=this.#expect(approved);
   if(!exact(historical,'companyId,digest,epoch,sequence')||historical.companyId!==this.#company||!Number.isInteger(historical.epoch)||historical.epoch<1||historical.epoch>current.activeEpoch||!Number.isSafeInteger(historical.sequence)||historical.sequence<0||!validHash(historical.digest))fail();
   const rootKey=this.#checkedKey(historical.epoch);
   try{
    const result=openSyncLabEnvelope({companyId:this.#company,epoch:historical.epoch,rootKey},wire);
    if(result.metadata.digest!==historical.digest||result.metadata.sequence!==historical.sequence){result.payload.fill(0);fail()}
    return result;
   }finally{rootKey.fill(0)}
  });
 }
 close(){this.#db.close()}
}
