import {OS_MODULE_IDS,type OsModuleId} from './osModuleRegistry.ts';
import {isCompanyId} from './osCompanyCatalog.ts';

/** OS-06D1: pure proposed policy. No identity verification, persistence or authority issued here.
 * A trusted future enforcement layer must supply authenticated actor, complete data dependencies,
 * current policy revision and company scope; local browser data is not a security boundary. */
export const PERMISSION_ACTIONS=['READ','WRITE','EXPORT'] as const;
export type PermissionAction=typeof PERMISSION_ACTIONS[number];
export type ModuleGrant=Readonly<{module:OsModuleId;actions:readonly PermissionAction[]}>;
export type PermissionEvent=Readonly<{kind:'SET_GRANTS';actor:string;subject:string;at:string;grants:readonly ModuleGrant[]}>|Readonly<{kind:'REVOKE';actor:string;subject:string;at:string}>;
export type CompanyPolicy=Readonly<{version:1;companyId:string;ownerId:string;createdAt:string;revision:number;events:readonly PermissionEvent[]}>;
export type PolicyCommand={kind:'SET_GRANTS';subject:string;grants:readonly ModuleGrant[]}|{kind:'REVOKE';subject:string};
export type PolicyRequest={companyId:string;actorId:string;revision:number;kind:'MODULE';action:PermissionAction;modules:readonly OsModuleId[]}|{companyId:string;actorId:string;revision:number;kind:'ADMIN';operation:'MANAGE_MEMBERS'|'VIEW_ACCESS_JOURNAL'|'FULL_BACKUP'|'FULL_RESTORE'|'COMPANY_SETTINGS'};
const ADMIN_OPS=['MANAGE_MEMBERS','VIEW_ACCESS_JOURNAL','FULL_BACKUP','FULL_RESTORE','COMPANY_SETTINGS'] as const;
const MAX_EVENTS=1000,MAX_MEMBERS=50;
const fail=():never=>{throw Error('Politique société invalide, refusée ou obsolète')};
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,k:string)=>Object.keys(v).sort().join(',')===k;
const stamp=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const moduleId=(v:unknown):v is OsModuleId=>typeof v==='string'&&(OS_MODULE_IDS as readonly string[]).includes(v);
const actionId=(v:unknown):v is PermissionAction=>typeof v==='string'&&(PERMISSION_ACTIONS as readonly string[]).includes(v);
const adminOp=(v:unknown):v is typeof ADMIN_OPS[number]=>typeof v==='string'&&(ADMIN_OPS as readonly string[]).includes(v);
function parseGrants(v:unknown):ModuleGrant[]{
 if(!Array.isArray(v)||!v.length||v.length>OS_MODULE_IDS.length)return fail();
 const seen=new Set<OsModuleId>();const result:ModuleGrant[]=[];
 for(const g of v){
  if(!obj(g)||!exact(g,'actions,module')||!moduleId(g.module)||seen.has(g.module)||!Array.isArray(g.actions)||!g.actions.length||g.actions.length>PERMISSION_ACTIONS.length||!g.actions.every(actionId)||new Set(g.actions).size!==g.actions.length||!g.actions.includes('READ'))return fail();
  const actions=g.actions;
  seen.add(g.module);result.push({module:g.module,actions:PERMISSION_ACTIONS.filter(a=>actions.includes(a))});
 }
 return result.sort((a,b)=>OS_MODULE_IDS.indexOf(a.module)-OS_MODULE_IDS.indexOf(b.module));
}
function parse(raw:unknown){
 if(!obj(raw)||!exact(raw,'companyId,createdAt,events,ownerId,revision,version')||raw.version!==1||!isCompanyId(raw.companyId)||!isCompanyId(raw.ownerId)||!stamp(raw.createdAt)||!Array.isArray(raw.events)||raw.events.length>MAX_EVENTS||raw.revision!==raw.events.length)return fail();
 const events:PermissionEvent[]=[],members=new Map<string,ModuleGrant[]>(),known=new Set<string>();let last=raw.createdAt;
 for(const e of raw.events){
  if(!obj(e)||e.actor!==raw.ownerId||!isCompanyId(e.subject)||e.subject===raw.ownerId||!stamp(e.at)||e.at<last)return fail();
  last=e.at;
  if(e.kind==='SET_GRANTS'&&exact(e,'actor,at,grants,kind,subject')){
   const grants=parseGrants(e.grants);known.add(e.subject);
   if(known.size>MAX_MEMBERS||JSON.stringify(members.get(e.subject))===JSON.stringify(grants))return fail();
   members.set(e.subject,grants);events.push({kind:e.kind,actor:raw.ownerId,subject:e.subject,at:e.at,grants});
  }else if(e.kind==='REVOKE'&&exact(e,'actor,at,kind,subject')&&members.has(e.subject)){
   members.delete(e.subject);events.push({kind:e.kind,actor:raw.ownerId,subject:e.subject,at:e.at});
  }else return fail();
 }
 const policy:CompanyPolicy={version:1,companyId:raw.companyId,ownerId:raw.ownerId,createdAt:raw.createdAt,revision:events.length,events};
 return {policy,members};
}
export function initializeCompanyPolicy(companyId:unknown,ownerId:unknown,at:unknown):CompanyPolicy{
 if(!isCompanyId(companyId)||!isCompanyId(ownerId)||!stamp(at))return fail();
 return {version:1,companyId,ownerId,createdAt:at,revision:0,events:[]};
}
export function parseCompanyPolicy(raw:unknown){return parse(raw).policy}
/** Simulated authority only. The actor argument is NOT a credential. */
export function changeCompanyPolicy(raw:unknown,companyId:unknown,actorId:unknown,expected:unknown,command:unknown,at:unknown,confirmed:unknown):CompanyPolicy{
 const {policy}=parse(raw);
 if(companyId!==policy.companyId||actorId!==policy.ownerId||expected!==policy.revision||confirmed!==true||!stamp(at)||!obj(command)||!isCompanyId(command.subject)||command.subject===policy.ownerId)return fail();
 let event:PermissionEvent;
 if(command.kind==='SET_GRANTS'&&exact(command,'grants,kind,subject'))event={kind:command.kind,actor:policy.ownerId,subject:command.subject,at,grants:parseGrants(command.grants)};
 else if(command.kind==='REVOKE'&&exact(command,'kind,subject'))event={kind:command.kind,actor:policy.ownerId,subject:command.subject,at};
 else return fail();
 return parseCompanyPolicy({...policy,revision:policy.revision+1,events:[...policy.events,event]});
}
/** Deny by default. The caller must derive every dependency from actual command and data, never trust user scopes. */
export function evaluateCompanyPolicy(raw:unknown,request:unknown):boolean{
 try{
  const {policy,members}=parse(raw);
  if(!obj(request)||request.companyId!==policy.companyId||request.revision!==policy.revision||!isCompanyId(request.actorId))return false;
  if(request.kind==='ADMIN')return exact(request,'actorId,companyId,kind,operation,revision')&&adminOp(request.operation)&&request.actorId===policy.ownerId;
  if(request.kind!=='MODULE'||!exact(request,'action,actorId,companyId,kind,modules,revision')||!actionId(request.action)||!Array.isArray(request.modules)||!request.modules.length||request.modules.length>OS_MODULE_IDS.length||!request.modules.every(moduleId)||new Set(request.modules).size!==request.modules.length)return false;
  const needed=request.action;
  if(request.actorId===policy.ownerId)return true;
  const grants=members.get(request.actorId);
  return !!grants&&request.modules.every(m=>grants.some(g=>g.module===m&&g.actions.includes(needed)));
 }catch{return false}
}
/** Recovery must never replace an already admitted policy with an older or divergent history. */
export function admitCompanyPolicySuccessor(current:unknown,incoming:unknown):CompanyPolicy{
 const a=parseCompanyPolicy(current),b=parseCompanyPolicy(incoming);
 if(a.companyId!==b.companyId||a.ownerId!==b.ownerId||a.createdAt!==b.createdAt||b.revision<a.revision||JSON.stringify(a.events)!==JSON.stringify(b.events.slice(0,a.revision)))return fail();
 return b;
}
