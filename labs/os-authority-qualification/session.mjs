import {randomBytes,createHash} from 'node:crypto';
import {isCompanyId} from '../../src/domain/osCompanyCatalog.ts';
import {parseCompanyPolicy,admitCompanyPolicySuccessor} from '../../src/domain/osCompanyPermissions.ts';
import {rehearseCommandAuthorization} from '../../src/domain/osCompanyCommandPolicy.ts';

/** Synthetic Node-only protocol rehearsal. Not a login endpoint or production authority.
 * Identity is injected by the trusted test harness AFTER a simulated verified authentication.
 * No HTTP listener, real credentials, browser storage, or business commands.
 */
export const SESSION_IDLE_MS=15*60*1000;
export const SESSION_ABSOLUTE_MS=8*60*60*1000;
const LIMIT=256;
const fail=()=>{throw Error('Session ou opération refusée')};
const digest=token=>createHash('sha256').update(token,'ascii').digest('hex');
const validToken=t=>typeof t==='string'&&/^[0-9a-f]{64}$/.test(t);
const exact=(v,k)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const isMember=(policy,actor)=>{
 if(policy.ownerId===actor)return true;
 const last=policy.events.filter(e=>e.subject===actor).at(-1);
 return last?.kind==='SET_GRANTS';
};
export class LabSessionAuthority{
 #clock;#last=-1;#sessions=new Map();#policies=new Map();
 constructor(clock=()=>Date.now()){if(typeof clock!=='function')fail();this.#clock=clock}
 #now(){
  const n=this.#clock();
  if(!Number.isSafeInteger(n)||n<0||n>Number.MAX_SAFE_INTEGER-SESSION_ABSOLUTE_MS||n<this.#last){this.#sessions.clear();fail()}
  this.#last=n;return n;
 }
 #policy(companyId){const p=this.#policies.get(companyId);if(!p)fail();return p}
 #sweep(now){for(const [k,s] of this.#sessions){if(now>=s.absoluteUntil||now>=s.idleUntil)this.#sessions.delete(k)}}
 /** Trusted fixture bootstrap/update; never exposed to a caller through a dispatch request. */
 admitPolicyFromHarness(raw){
  const p=parseCompanyPolicy(raw),old=this.#policies.get(p.companyId);
  if(old)admitCompanyPolicySuccessor(old,p);
  this.#policies.set(p.companyId,p);
  if(old&&old.revision!==p.revision)for(const [k,s] of this.#sessions)if(s.companyId===p.companyId)this.#sessions.delete(k);
 }
 issueAfterVerifiedIdentityFromHarness(companyId,actorId){
  const now=this.#now();this.#sweep(now);
  if(!isCompanyId(companyId)||!isCompanyId(actorId))fail();
  const p=this.#policy(companyId);
  if(!isMember(p,actorId)||this.#sessions.size>=LIMIT)fail();
  const token=randomBytes(32).toString('hex'),key=digest(token);
  if(this.#sessions.has(key))fail();
  this.#sessions.set(key,{companyId,actorId,revision:p.revision,idleUntil:now+SESSION_IDLE_MS,absoluteUntil:now+SESSION_ABSOLUTE_MS});
  return token;
 }
 /** Only a token and command request cross the simulated trust boundary.
  * The request may name a company/revision for anti-confusion, never assert an actor or scopes.
  * Returned context is authority-internal, NOT a client capability or reusable grant.
  */
 authorize(token,request){
  const now=this.#now();this.#sweep(now);
  if(!validToken(token)||!exact(request,'command,companyId,revision'))fail();
  const key=digest(token),s=this.#sessions.get(key);
  if(!s||request.companyId!==s.companyId||request.revision!==s.revision)fail();
  const p=this.#policy(s.companyId);
  if(p.revision!==s.revision||!isMember(p,s.actorId)){this.#sessions.delete(key);fail()}
  const ctx={companyId:s.companyId,actorId:s.actorId,revision:s.revision};
  if(!rehearseCommandAuthorization(p,ctx,request.command))fail();
  s.idleUntil=Math.min(now+SESSION_IDLE_MS,s.absoluteUntil);
  return Object.freeze(ctx);
 }
 logout(token){if(!validToken(token))fail();this.#sessions.delete(digest(token))}
 /** Trusted account disable event; does not modify grants or prove a new login is impossible.
  * The real authenticator must refuse subsequent authentication for disabled accounts. */
 revokeActorSessionsFromHarness(actorId){
  if(!isCompanyId(actorId))fail();
  for(const [k,s] of this.#sessions)if(s.actorId===actorId)this.#sessions.delete(k);
 }
}
