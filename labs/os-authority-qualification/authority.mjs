import {DatabaseSync} from 'node:sqlite';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {isCompanyId} from '../../src/domain/osCompanyCatalog.ts';
import {parseCompanyPolicy,admitCompanyPolicySuccessor} from '../../src/domain/osCompanyPermissions.ts';
import {rehearseCommandAuthorization} from '../../src/domain/osCompanyCommandPolicy.ts';
import {recordSnapshot} from '../../src/data/reviewedRecord.ts';
import {parseContactCommand,contactAuthorizationRequest,planContactCommand} from './contacts.mjs';
import {SESSION_IDLE_MS,SESSION_ABSOLUTE_MS} from './session.mjs';

/** Synthetic, in-memory SQLite qualification only. No file, HTTP, credentials or real data.
 * The synchronous transaction is the sole dispatcher boundary. Harness methods are not RPCs.
 */
const fail=()=>{throw Error('Opération refusée')};
const digest=v=>createHash('sha256').update(v).digest('hex');
const tokenOk=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const member=(p,id)=>p.ownerId===id||p.events.filter(e=>e.subject===id).at(-1)?.kind==='SET_GRANTS';
export class LabContactAuthority{
 #db=new DatabaseSync(':memory:');#clock;#last=-1;#fault;
 constructor({clock=()=>Date.now(),fault=()=>{}}={}){
  this.#clock=clock;this.#fault=fault;
  this.#db.exec(`PRAGMA foreign_keys=ON;
   CREATE TABLE policies(company TEXT PRIMARY KEY, body TEXT NOT NULL) STRICT;
   CREATE TABLE sessions(digest TEXT PRIMARY KEY, company TEXT NOT NULL REFERENCES policies(company), actor TEXT NOT NULL, revision INTEGER NOT NULL, idle INTEGER NOT NULL, absolute INTEGER NOT NULL) STRICT;
   CREATE TABLE contacts(company TEXT NOT NULL REFERENCES policies(company), id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(company,id)) STRICT;
   CREATE TABLE receipts(company TEXT NOT NULL, actor TEXT NOT NULL, request TEXT NOT NULL, fingerprint TEXT NOT NULL, contact TEXT NOT NULL, PRIMARY KEY(company,actor,request), FOREIGN KEY(company,contact) REFERENCES contacts(company,id)) STRICT;
   CREATE TABLE journal(seq INTEGER PRIMARY KEY, company TEXT NOT NULL, actor TEXT NOT NULL, request TEXT NOT NULL, command TEXT NOT NULL, contact TEXT NOT NULL, revision INTEGER NOT NULL, at TEXT NOT NULL, UNIQUE(company,actor,request), FOREIGN KEY(company,actor,request) REFERENCES receipts(company,actor,request)) STRICT;`);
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
  if(!tokenOk(token))fail();const q=parseContactCommand(raw),now=this.#now(),key=digest(token);
  return this.#tx(()=>{
   const s=this.#db.prepare('SELECT * FROM sessions WHERE digest=?').get(key);
   if(!s||s.idle<=now||s.absolute<=now||q.companyId!==s.company||q.revision!==s.revision)fail();
   const p=this.#policy(s.company),ctx={companyId:s.company,actorId:s.actor,revision:s.revision};
   if(p.revision!==s.revision||!member(p,s.actor)||!rehearseCommandAuthorization(p,ctx,contactAuthorizationRequest(q).command))fail();
   const mutation=q.command==='contacts.create'||q.command==='contacts.update';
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
 }
 /** Fixture-only inspection: no sessions or credentials returned, never a dispatcher command. */
 inspectFromHarness(company){
  if(!isCompanyId(company))fail();
  return {contacts:this.#rows(company),receipts:this.#db.prepare('SELECT actor,request,contact FROM receipts WHERE company=? ORDER BY actor,request').all(company).map(x=>({...x})),journal:this.#db.prepare('SELECT seq,company,actor,request,command,contact,revision,at FROM journal WHERE company=? ORDER BY seq').all(company).map(x=>({...x}))};
 }
 close(){this.#db.close()}
}
