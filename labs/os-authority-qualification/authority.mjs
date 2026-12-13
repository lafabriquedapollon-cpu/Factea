import {existsSync,lstatSync,realpathSync,readFileSync,openSync,closeSync,writeFileSync,fsyncSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {isCompanyId} from '../../src/domain/osCompanyCatalog.ts';
import {parseCompanyPolicy,admitCompanyPolicySuccessor} from '../../src/domain/osCompanyPermissions.ts';
import {rehearseCommandAuthorization} from '../../src/domain/osCompanyCommandPolicy.ts';
import {recordSnapshot} from '../../src/data/reviewedRecord.ts';
import {parseContactCommand,contactAuthorizationRequest,planContactCommand} from './contacts.mjs';
import {SESSION_IDLE_MS,SESSION_ABSOLUTE_MS} from './session.mjs';

/** Synthetic SQLite qualification only. Memory or dedicated temporary fixture file; no HTTP, real credentials or real data.
 * The synchronous transaction is the sole dispatcher boundary. Harness methods are not RPCs.
 */
const fail=()=>{throw Error('Opération refusée')};
const digest=v=>createHash('sha256').update(v).digest('hex');
const tokenOk=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const member=(p,id)=>p.ownerId===id||p.events.filter(e=>e.subject===id).at(-1)?.kind==='SET_GRANTS';
const APP_ID=1178681681;
const MAX_CHECKPOINT_BYTES=16*1024*1024;
function snapshotBytes(file){const size=lstatSync(file).size;if(size<512||size>MAX_CHECKPOINT_BYTES)fail();const bytes=readFileSync(file);if(bytes.length!==size)fail();return bytes}
function snapshotAnchor(bytes){return {version:1,bytes:bytes.length,sha256:digest(bytes)}}
function matchAnchor(bytes,anchor){if(!anchor||typeof anchor!=='object'||Object.keys(anchor).sort().join(',')!=='bytes,sha256,version'||anchor.version!==1||anchor.bytes!==bytes.length||!tokenOk(anchor.sha256)||anchor.sha256!==digest(bytes))fail()}

function fixturePath(directory,create){
 if(typeof directory!=='string'||!/^factea-authority-qual-[A-Za-z0-9]{6}$/.test(basename(directory))||dirname(realpathSync(directory))!==realpathSync(tmpdir())||lstatSync(directory).isSymbolicLink())fail();
 const file=join(realpathSync(directory),'authority.sqlite');
 if(create?existsSync(file):(!existsSync(file)||!lstatSync(file).isFile()||lstatSync(file).isSymbolicLink()))fail();
 return file;
}
const schema=`CREATE TABLE policies(company TEXT PRIMARY KEY, body TEXT NOT NULL) STRICT;
   CREATE TABLE contacts(company TEXT NOT NULL REFERENCES policies(company), id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(company,id)) STRICT;
   CREATE TABLE receipts(company TEXT NOT NULL, actor TEXT NOT NULL, request TEXT NOT NULL, fingerprint TEXT NOT NULL, contact TEXT NOT NULL, PRIMARY KEY(company,actor,request), FOREIGN KEY(company,contact) REFERENCES contacts(company,id)) STRICT;
   CREATE TABLE journal(seq INTEGER PRIMARY KEY, company TEXT NOT NULL, actor TEXT NOT NULL, request TEXT NOT NULL, command TEXT NOT NULL, contact TEXT NOT NULL, revision INTEGER NOT NULL, at TEXT NOT NULL, UNIQUE(company,actor,request), FOREIGN KEY(company,actor,request) REFERENCES receipts(company,actor,request)) STRICT;
   CREATE TABLE denials(seq INTEGER PRIMARY KEY, at TEXT NOT NULL, reason TEXT NOT NULL CHECK(reason='REFUSED')) STRICT;
   CREATE TRIGGER journal_no_update BEFORE UPDATE ON journal BEGIN SELECT RAISE(ABORT,'append only'); END;
   CREATE TRIGGER journal_no_delete BEFORE DELETE ON journal BEGIN SELECT RAISE(ABORT,'append only'); END;
   CREATE TRIGGER receipts_no_update BEFORE UPDATE ON receipts BEGIN SELECT RAISE(ABORT,'append only'); END;
   CREATE TRIGGER receipts_no_delete BEFORE DELETE ON receipts BEGIN SELECT RAISE(ABORT,'append only'); END;
   CREATE TRIGGER denials_no_update BEFORE UPDATE ON denials BEGIN SELECT RAISE(ABORT,'append only'); END;
   CREATE TRIGGER denials_no_delete BEFORE DELETE ON denials BEGIN SELECT RAISE(ABORT,'append only'); END;`;
function schemaRows(db){return db.prepare("SELECT type,name,tbl_name,sql FROM main.sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all().map(x=>({...x}))}
export class LabContactAuthority{
 #db;#clock;#last=-1;#fault;#usageGate;
 constructor({clock=()=>Date.now(),fault=()=>{},fixtureDirectory,create=false,usageGateFromHarness}={}){
  if(usageGateFromHarness!==undefined&&typeof usageGateFromHarness!=='function')fail();
  this.#usageGate=usageGateFromHarness;
  this.#clock=clock;this.#fault=fault;
  const memory=fixtureDirectory===undefined;
  this.#db=new DatabaseSync(memory?':memory:':fixturePath(fixtureDirectory,create));
  try{
   this.#db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;');
   if(!memory){const mode=this.#db.prepare('PRAGMA journal_mode=DELETE').get();if(mode.journal_mode!=='delete')fail()}
   if(memory||create)this.#tx(()=>this.#db.exec(schema+'PRAGMA application_id='+APP_ID+';PRAGMA user_version=1;'));
   if(this.#db.prepare('PRAGMA application_id').get().application_id!==APP_ID||this.#db.prepare('PRAGMA user_version').get().user_version!==1)fail();
   const reference=new DatabaseSync(':memory:');try{reference.exec(schema);if(recordSnapshot(schemaRows(reference))!==recordSnapshot(schemaRows(this.#db)))fail()}finally{reference.close()}
   if(this.#db.prepare('PRAGMA quick_check').get().quick_check!=='ok'||this.#db.prepare('PRAGMA foreign_key_check').all().length)fail();
   // Session table private to this connection. Restart/other connection cannot revive a bearer.
   this.#db.exec('CREATE TEMP TABLE sessions(digest TEXT PRIMARY KEY, company TEXT NOT NULL, actor TEXT NOT NULL, revision INTEGER NOT NULL, idle INTEGER NOT NULL, absolute INTEGER NOT NULL) STRICT;');
   for(const r of this.#db.prepare('SELECT company FROM policies').all())this.#policy(r.company);
  }catch(e){this.#db.close();throw e}
 }
 #tx(fn){this.#db.exec('BEGIN IMMEDIATE');try{const v=fn();this.#db.exec('COMMIT');return v}catch(e){this.#db.exec('ROLLBACK');throw e}}
 #now(){const n=this.#clock();if(!Number.isSafeInteger(n)||n<0||n>253402300799999-SESSION_ABSOLUTE_MS||n<this.#last){this.#db.exec('DELETE FROM sessions');fail()}this.#last=n;return n}
 #policy(company){const r=this.#db.prepare('SELECT body FROM policies WHERE company=?').get(company);if(!r)fail();const p=parseCompanyPolicy(JSON.parse(r.body));if(p.companyId!==company)fail();return p}
 #rows(company){return this.#db.prepare('SELECT id,body FROM contacts WHERE company=? ORDER BY id').all(company).map(r=>{const v=JSON.parse(r.body);if(v.id!==r.id)fail();return v})}
 #expire(now){this.#db.prepare('DELETE FROM sessions WHERE idle<=? OR absolute<=?').run(now,now)}
 admitPolicyFromHarness(raw){
  const p=parseCompanyPolicy(raw);
  return this.#tx(()=>{
   const old=this.#db.prepare('SELECT body FROM policies WHERE company=?').get(p.companyId);
   if(old)admitCompanyPolicySuccessor(JSON.parse(old.body),p);
   this.#db.prepare('INSERT INTO policies(company,body) VALUES (?,?) ON CONFLICT(company) DO UPDATE SET body=excluded.body').run(p.companyId,JSON.stringify(p));
   this.#db.prepare('DELETE FROM sessions WHERE company=? AND revision<>?').run(p.companyId,p.revision);
  });
 }
 issueAfterVerifiedIdentityFromHarness(company,actor){
  if(!isCompanyId(company)||!isCompanyId(actor))fail();const now=this.#now();
  return this.#tx(()=>{this.#expire(now);const p=this.#policy(company);
   if(!member(p,actor)||this.#db.prepare('SELECT count(*) n FROM sessions').get().n>=256)fail();
   const token=randomBytes(32).toString('hex');
   this.#db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').run(digest(token),company,actor,p.revision,now+SESSION_IDLE_MS,now+SESSION_ABSOLUTE_MS);return token;
  });
 }
 logout(token){if(!tokenOk(token))fail();this.#tx(()=>this.#db.prepare('DELETE FROM sessions WHERE digest=?').run(digest(token)))}
 dispatch(token,raw){
  let now;
  try{
  if(!tokenOk(token))fail();const q=parseContactCommand(raw);now=this.#now();const key=digest(token);
  return this.#tx(()=>{
   const s=this.#db.prepare('SELECT * FROM sessions WHERE digest=?').get(key);
   if(!s||s.idle<=now||s.absolute<=now||q.companyId!==s.company||q.revision!==s.revision)fail();
   const p=this.#policy(s.company),ctx={companyId:s.company,actorId:s.actor,revision:s.revision};
   if(p.revision!==s.revision||!member(p,s.actor)||!rehearseCommandAuthorization(p,ctx,contactAuthorizationRequest(q).command))fail();
   const mutation=q.command==='contacts.create'||q.command==='contacts.update';
   // Optional OS-07D2 isolated harness gate, after session and full company policy;
   // before receipt replay or any write. Never accepts client licence assertions.
   if(mutation&&this.#usageGate&&this.#usageGate({companyId:s.company,actorId:s.actor,command:'contacts.write',now})!==true)fail();
   const renew=()=>this.#db.prepare('UPDATE sessions SET idle=? WHERE digest=?').run(Math.min(now+SESSION_IDLE_MS,s.absolute),key);
   const fingerprint=digest(recordSnapshot(q));
   if(mutation){
    const receipt=this.#db.prepare('SELECT fingerprint,contact FROM receipts WHERE company=? AND actor=? AND request=?').get(s.company,s.actor,q.requestId);
    if(receipt){if(receipt.fingerprint!==fingerprint)fail();renew();return {requestId:q.requestId,id:receipt.contact}}
    if(this.#db.prepare('SELECT count(*) n FROM receipts').get().n>=10000)fail();
   }
   const at=new Date(now).toISOString(),plan=planContactCommand(s.company,q,this.#rows(s.company),{now:at,generatedId:randomUUID()});
   if(plan.kind==='READ'){renew();return plan.response}
   if(q.command==='contacts.create')this.#db.prepare('INSERT INTO contacts VALUES (?,?,?)').run(s.company,plan.next.id,JSON.stringify(plan.next));
   else if(this.#db.prepare('UPDATE contacts SET body=? WHERE company=? AND id=?').run(JSON.stringify(plan.next),s.company,plan.next.id).changes!==1)fail();
   this.#fault('AFTER_CONTACT');
   this.#db.prepare('INSERT INTO receipts VALUES (?,?,?,?,?)').run(s.company,s.actor,q.requestId,fingerprint,plan.next.id);
   this.#fault('AFTER_RECEIPT');
   this.#db.prepare('INSERT INTO journal(company,actor,request,command,contact,revision,at) VALUES (?,?,?,?,?,?,?)').run(s.company,s.actor,q.requestId,q.command,plan.next.id,s.revision,at);
   this.#fault('AFTER_JOURNAL');
   renew();return {requestId:q.requestId,id:plan.next.id};
  });
  }catch(e){
   // Separate transaction after rollback. No client payload/actor/tenant/secret in refusal log.
   // At capacity or storage failure, fail closed; preserve business state and surface audit failure.
   try{this.#tx(()=>{if(this.#db.prepare('SELECT count(*) n FROM denials').get().n>=10000)throw Error('Journal refus saturé');this.#db.prepare("INSERT INTO denials(at,reason) VALUES (?,'REFUSED')").run(new Date(now??this.#now()).toISOString())})}catch{throw Error('Opération refusée : journal indisponible')}
   throw e;
  }
 }
 inspectDenialsFromHarness(){return this.#db.prepare('SELECT seq,at,reason FROM denials ORDER BY seq').all().map(x=>({...x}))}
 inspectStorageFromHarness(){return {synchronous:this.#db.prepare('PRAGMA synchronous').get().synchronous,integrity:this.#db.prepare('PRAGMA integrity_check').get().integrity_check,foreignKeys:this.#db.prepare('PRAGMA foreign_key_check').all().length}}
 
 /** Fixture-only inspection: no sessions or credentials returned, never a dispatcher command. */
 inspectFromHarness(company){
  if(!isCompanyId(company))fail();
  return {contacts:this.#rows(company),receipts:this.#db.prepare('SELECT actor,request,contact FROM receipts WHERE company=? ORDER BY actor,request').all(company).map(x=>({...x})),journal:this.#db.prepare('SELECT seq,company,actor,request,command,contact,revision,at FROM journal WHERE company=? ORDER BY seq').all(company).map(x=>({...x}))};
 }

 /** Offline synthetic checkpoint admission; never an RPC or an authority-wide live rollback fence. */
 verifyRecoveryFromHarness(){
  return this.#tx(()=>{
   const checks=this.inspectStorageFromHarness();if(checks.integrity!=='ok'||checks.foreignKeys!==0)fail();
   const policies=this.#db.prepare('SELECT company FROM policies ORDER BY company').all();
   for(const {company} of policies){
    const p=this.#policy(company);
    planContactCommand(company,{companyId:company,revision:p.revision,requestId:company,command:'contacts.list',payload:{offset:0,limit:1}},this.#rows(company),{});
    for(const j of this.#db.prepare('SELECT * FROM journal WHERE company=?').all(company)){
     if(!isCompanyId(j.actor)||!isCompanyId(j.request)||!isCompanyId(j.contact)||!['contacts.create','contacts.update'].includes(j.command)||!Number.isSafeInteger(j.revision)||j.revision<0||j.revision>p.revision||!Number.isFinite(Date.parse(j.at))||new Date(j.at).toISOString()!==j.at)fail();
    }
   }
   const orphan=this.#db.prepare('SELECT count(*) n FROM receipts r LEFT JOIN journal j ON j.company=r.company AND j.actor=r.actor AND j.request=r.request WHERE j.seq IS NULL OR j.contact<>r.contact').get().n;
   const missing=this.#db.prepare('SELECT count(*) n FROM contacts c WHERE NOT EXISTS (SELECT 1 FROM receipts r WHERE r.company=c.company AND r.contact=c.id)').get().n;
   if(orphan||missing||this.#db.prepare('SELECT count(*) n FROM receipts').get().n>10000||this.#db.prepare('SELECT count(*) n FROM denials').get().n>10000)fail();
   for(const r of this.#db.prepare('SELECT fingerprint FROM receipts').all())if(!tokenOk(r.fingerprint))fail();
   return {policies:policies.length,contacts:this.#db.prepare('SELECT count(*) n FROM contacts').get().n,receipts:this.#db.prepare('SELECT count(*) n FROM receipts').get().n,journal:this.#db.prepare('SELECT count(*) n FROM journal').get().n};
  });
 }
 checkpointFromHarness(directory){
  const file=fixturePath(directory,true);
  try{
   this.#db.prepare('VACUUM INTO ?').run(file);
   validateCheckpoint(directory);
   return Object.freeze(snapshotAnchor(snapshotBytes(file)));
  }catch(e){rmSync(file,{force:true});throw e}
 }
 close(){this.#db.close()}
}

function validateCheckpoint(directory){
 const h=new LabContactAuthority({fixtureDirectory:directory});
 try{return h.verifyRecoveryFromHarness()}finally{h.close()}
}
/** Latest trusted anchor MUST be supplied separately by the harness. Never derive it
 * from the backup under restoration. Restore into a new fixture, never replace source
 * or active DB. The operator must quiesce the authoritative writer before cutover. */
export function restoreAuthorityFromHarness({snapshotDirectory,destinationDirectory,anchor}){
 const source=fixturePath(snapshotDirectory,false),destination=fixturePath(destinationDirectory,true);
 const bytes=snapshotBytes(source);matchAnchor(bytes,anchor);
 let fd,created=false;
 try{
  fd=openSync(destination,'wx',0o600);created=true;
  try{writeFileSync(fd,bytes);fsyncSync(fd)}finally{closeSync(fd);fd=undefined}
  const result=validateCheckpoint(destinationDirectory);
  matchAnchor(snapshotBytes(destination),anchor);
  return result;
 }catch(e){if(created)rmSync(destination,{force:true});throw e}
}
