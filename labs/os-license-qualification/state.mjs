import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,realpathSync} from 'node:fs';
import {basename,dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {uuid,fail,parseWire} from './wire.mjs';
import {verifyLabLicense} from './license.mjs';
import {evaluateLabUsage} from './usage.mjs';

// LAB: durable local state, independent approved checkpoint supplied by trusted harness.
// No real activation service, trusted clock, device attestation or product DB access.
const APP_ID=1178681685;
const exact=(x,k)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k;
const sha=x=>createHash('sha256').update(x).digest('hex');
const time=x=>Number.isSafeInteger(x)&&x>=0;
const schema=`CREATE TABLE state(id INTEGER PRIMARY KEY CHECK(id=1), installation TEXT NOT NULL, wire BLOB, trial_used INTEGER NOT NULL CHECK(trial_used IN(0,1)), CHECK(wire IS NOT NULL OR trial_used=0)) STRICT;`;
const schemaRows=db=>JSON.stringify(db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all());
function pathFor(directory,create){
 if(typeof directory!=='string'||!/^factea-license-state-[A-Za-z0-9]{6}$/.test(basename(directory))||lstatSync(directory).isSymbolicLink()||dirname(realpathSync(directory))!==realpathSync(tmpdir()))fail();
 const p=join(realpathSync(directory),'license.sqlite');
 if(create?existsSync(p):(!existsSync(p)||!lstatSync(p).isFile()||lstatSync(p).isSymbolicLink()))fail();
 return p;
}
function matches(a,b){
 return exact(b,'digest,installationId,licenseId,revision,trialUsed,version')&&Object.keys(a).every(k=>a[k]===b[k]);
}
export class LabLicenseState{
 #db;#installation;
 constructor({directory,installationId,create=false,approvedCheckpoint}){
  if(!uuid(installationId)||typeof create!=='boolean'||(create&&approvedCheckpoint!==undefined))fail();
  this.#installation=installationId;this.#db=new DatabaseSync(pathFor(directory,create));
  try{
   this.#db.exec('PRAGMA busy_timeout=5000;PRAGMA synchronous=FULL;PRAGMA trusted_schema=OFF;');
   if(this.#db.prepare('PRAGMA journal_mode=DELETE').get().journal_mode!=='delete')fail();
   if(create)this.#tx(()=>{
    this.#db.exec(schema+'PRAGMA application_id='+APP_ID+';PRAGMA user_version=1;');
    this.#db.prepare('INSERT INTO state VALUES(1,?,NULL,0)').run(installationId);
   });
   const reference=new DatabaseSync(':memory:');
   try{reference.exec(schema);if(schemaRows(reference)!==schemaRows(this.#db))fail()}finally{reference.close()}
   if(this.#db.prepare('PRAGMA application_id').get().application_id!==APP_ID||this.#db.prepare('PRAGMA user_version').get().user_version!==1||this.#db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')fail();
   this.#tx(()=>{const state=this.#state();if(!create&&!matches(state.checkpoint,approvedCheckpoint))fail()});
  }catch{this.#db.close();fail()}
 }
 #tx(fn){this.#db.exec('BEGIN IMMEDIATE');try{const result=fn();this.#db.exec('COMMIT');return result}catch(e){this.#db.exec('ROLLBACK');throw e}}
 #state(){
  const rows=this.#db.prepare('SELECT * FROM state').all();
  if(rows.length!==1||rows[0].installation!==this.#installation||![0,1].includes(rows[0].trial_used))fail();
  const r=rows[0],wire=r.wire===null?null:Buffer.from(r.wire),claims=wire===null?null:parseWire(wire).claims,trialUsed=r.trial_used===1;
  if(claims&&(claims.installationId!==this.#installation||(claims.kind==='TRIAL'&&(!trialUsed||claims.revision!==1))))fail();
  const checkpoint=Object.freeze({version:1,installationId:this.#installation,licenseId:claims?.licenseId??null,revision:claims?.revision??0,digest:wire===null?null:sha(wire),trialUsed});
  return {wire,claims,checkpoint};
 }
 #expect(approved){const s=this.#state();if(!matches(s.checkpoint,approved))fail();return s}
 checkpointFromHarness(){return this.#tx(()=>this.#state().checkpoint)}
 admitFromHarness(approved,raw,approvedKeyRing,trustedNow){
  // Only an explicitly approved, currently usable signed license is installed.
  // Current license may be expired or its signing key retired; the exact external checkpoint
  // binds its historical bytes. Never require old key retention to accept a new signed revision.
  if(!time(trustedNow)||!(raw instanceof Uint8Array)||raw.byteLength<1||raw.byteLength>4096)fail();
  const wire=Buffer.from(raw),verified=verifyLabLicense(wire,{approvedKeyRing,installationId:this.#installation}),c=verified.claims;
  if(trustedNow<c.startsAt||trustedNow>=c.expiresAt)fail();
  return this.#tx(()=>{
   const s=this.#expect(approved);
   if(s.wire?.equals(wire))return {kind:'ALREADY_CURRENT',checkpoint:s.checkpoint};
   if(s.claims===null){if(c.revision!==1)fail()}
   else{
    if(c.licenseId!==s.claims.licenseId||s.claims.revision===Number.MAX_SAFE_INTEGER||c.revision!==s.claims.revision+1||c.issuedAt<s.claims.issuedAt||c.kind!=='SUBSCRIPTION')fail();
   }
   this.#db.prepare('UPDATE state SET wire=?,trial_used=? WHERE id=1').run(wire,s.checkpoint.trialUsed||c.kind==='TRIAL'?1:0);
   return {kind:'ADMITTED',checkpoint:this.#state().checkpoint};
  });
 }
 evaluate(approved,request,approvedKeyRing){
  // Even loss of local licence state must not block data consultation/export/recovery.
  // Caller cannot override installation or inject verified claims.
  let verifiedClaims;
  try{
   const s=this.#tx(()=>this.#expect(approved));
   if(s.wire){
    const {claims}=verifyLabLicense(s.wire,{approvedKeyRing,installationId:this.#installation});
    const {version,installationId,kind,modules,startsAt,expiresAt}=claims;
    verifiedClaims={version,installationId,kind,modules,startsAt,expiresAt};
   }
  }catch{}
  return evaluateLabUsage({...request,installationId:this.#installation,verifiedClaims});
 }
 close(){this.#db.close()}
}
