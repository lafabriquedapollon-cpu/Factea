import {DatabaseSync} from 'node:sqlite';
import {existsSync,lstatSync,realpathSync,openSync,closeSync} from 'node:fs';
import {basename,dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {labBillingGenesis,appendLabBillingEvent,inspectLabBilling,reconstructLabBillingCheckpoint} from './billing-events.mjs';

// Isolated fixture journal; external checkpoint and provider public key are trusted harness inputs.
// No real payments, network, product DB, independent witness service or license issuance.
const APP_ID=1178681687,LIMIT=128;
const fail=()=>{throw Error('Journal de facturation LAB refusé')};
const schema=`CREATE TABLE scope(id INTEGER PRIMARY KEY CHECK(id=1),genesis TEXT NOT NULL) STRICT;
CREATE TABLE events(sequence INTEGER PRIMARY KEY CHECK(sequence BETWEEN 1 AND 128),wire BLOB NOT NULL CHECK(length(wire) BETWEEN 1 AND 4096)) STRICT;
CREATE TRIGGER scope_no_update BEFORE UPDATE ON scope BEGIN SELECT RAISE(ABORT,'immutable scope'); END;
CREATE TRIGGER scope_no_delete BEFORE DELETE ON scope BEGIN SELECT RAISE(ABORT,'immutable scope'); END;
CREATE TRIGGER events_no_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT,'append only'); END;
CREATE TRIGGER events_no_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT,'append only'); END;
CREATE TRIGGER events_next BEFORE INSERT ON events WHEN NEW.sequence != COALESCE((SELECT MAX(sequence) FROM events),0)+1 BEGIN SELECT RAISE(ABORT,'sequence'); END;`;
const schemaRows=db=>JSON.stringify(db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all());
const match=(a,b)=>!!b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).length===Object.keys(a).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&a[k]===b[k]);
function pathFor(directory,create){
 if(typeof directory!=='string'||!/^factea-billing-journal-[A-Za-z0-9]{6}$/.test(basename(directory))||!lstatSync(directory).isDirectory()||lstatSync(directory).isSymbolicLink()||dirname(realpathSync(directory))!==realpathSync(tmpdir()))fail();
 const p=join(realpathSync(directory),'billing.sqlite');
 if(create){closeSync(openSync(p,'wx',0o600))}
 else if(!existsSync(p)||!lstatSync(p).isFile()||lstatSync(p).isSymbolicLink())fail();
 return p;
}
export class LabBillingJournal{
 #db;#orders;#key;#genesis;#fault;
 constructor({directory,orders,publicKey,create=false,approvedCheckpoint,faultFromHarness=()=>{}}={}){
  if(typeof create!=='boolean'||typeof faultFromHarness!=='function')fail();
  this.#orders=structuredClone(orders);this.#key=publicKey;this.#genesis=labBillingGenesis(this.#orders,this.#key);this.#fault=faultFromHarness;
  if(create&&!match(this.#genesis,approvedCheckpoint))fail();
  this.#db=new DatabaseSync(pathFor(directory,create));
  try{
   this.#db.exec('PRAGMA busy_timeout=5000;PRAGMA synchronous=FULL;PRAGMA trusted_schema=OFF;');
   if(this.#db.prepare('PRAGMA journal_mode=DELETE').get().journal_mode!=='delete')fail();
   if(create)this.#tx(()=>{this.#db.exec(schema+'PRAGMA application_id='+APP_ID+';PRAGMA user_version=1;');this.#db.prepare('INSERT INTO scope VALUES(1,?)').run(JSON.stringify(this.#genesis))});
   const reference=new DatabaseSync(':memory:');
   try{reference.exec(schema);if(schemaRows(reference)!==schemaRows(this.#db))fail()}finally{reference.close()}
   if(this.#db.prepare('PRAGMA application_id').get().application_id!==APP_ID||this.#db.prepare('PRAGMA user_version').get().user_version!==1||this.#db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')fail();
   this.#tx(()=>this.#expect(approvedCheckpoint));
  }catch(e){this.#db.close();throw e}
 }
 #tx(fn){this.#db.exec('BEGIN IMMEDIATE');try{const r=fn();this.#db.exec('COMMIT');return r}catch(e){this.#db.exec('ROLLBACK');throw e}}
 #read(){
  const scope=this.#db.prepare('SELECT id,genesis FROM scope LIMIT 2').all();
  if(scope.length!==1||scope[0].id!==1||scope[0].genesis!==JSON.stringify(this.#genesis))fail();
  const rows=this.#db.prepare('SELECT sequence,wire FROM events ORDER BY sequence LIMIT 129').all();
  if(rows.length>LIMIT||rows.some((r,i)=>r.sequence!==i+1||!(r.wire instanceof Uint8Array)||r.wire.length<1||r.wire.length>4096))fail();
  const journal=rows.map(r=>Buffer.from(r.wire)),checkpoint=reconstructLabBillingCheckpoint(this.#orders,journal,this.#key);
  if(checkpoint.sequence!==rows.length)fail();return {journal,checkpoint};
 }
 #expect(approved){const s=this.#read();if(!match(s.checkpoint,approved))fail();return s}
 append(approved,raw){
  if(!(raw instanceof Uint8Array)||raw.byteLength<1||raw.byteLength>4096)fail();
  const wire=Buffer.from(raw);
  return this.#tx(()=>{
   const s=this.#expect(approved),r=appendLabBillingEvent({orders:this.#orders,journal:s.journal,publicKey:this.#key,approved:s.checkpoint,raw:wire});
   if(r.kind==='ALREADY_APPLIED')return r;
   this.#db.prepare('INSERT INTO events(sequence,wire) VALUES(?,?)').run(r.checkpoint.sequence,wire);
   this.#fault('after-insert-before-commit');
   if(!match(this.#read().checkpoint,r.checkpoint))fail();
   return r;
  });
 }
 inspect(approved,now){return this.#tx(()=>{const s=this.#expect(approved);return inspectLabBilling({orders:this.#orders,journal:s.journal,publicKey:this.#key,approved:s.checkpoint,now})})}
 // Synchronous trusted harness only; hold billing write fence while reconciling authority.
 // The authority has its own commit, so this is NOT a cross-database atomic transaction.
 withApprovedCoverageFromHarness(approved,now,fn){
  if(typeof fn!=='function')fail();
  return this.#tx(()=>{const s=this.#expect(approved),view=inspectLabBilling({orders:this.#orders,journal:s.journal,publicKey:this.#key,approved:s.checkpoint,now});return fn(view,s.checkpoint)});
 }
 // Only the synthetic harness can inspect a reconstructed candidate. This is NOT a trusted
 // recovery witness and must never auto-approve a restored or externally modified database.
 checkpointFromHarness(){return this.#tx(()=>this.#read().checkpoint)}
 storageFromHarness(){return this.#tx(()=>({synchronous:this.#db.prepare('PRAGMA synchronous').get().synchronous,integrity:this.#db.prepare('PRAGMA integrity_check').get().integrity_check,events:this.#read().journal.length}))}
 close(){this.#db.close()}
}
