/** OS-06C1: pure local partition contract. No IndexedDB, browser preferences, or authority grants. */
export const MAX_LOCAL_COMPANIES=30;
export const COMPANY_CATALOG_DB='factea-local-company-catalog-v1';
export const COMPANY_DB_PREFIX='factea-docu-lab-os18-company-';
export type CompanyId=string;
export type CompanyOrigin='NEW'|'LEGACY_DEVICE'|'BOUND_BACKUP';
export type LocalCompany=Readonly<{id:CompanyId;label:string;createdAt:string;origin:CompanyOrigin;state:'PENDING'|'READY'}>;
export type CompanyCatalog=Readonly<{version:1;revision:number;companies:readonly LocalCompany[]}>;
export type CompanySelection=Readonly<{companyId:CompanyId;database:string;catalogRevision:number;sessionId:string;epoch:number}>;
export type CompanyCommand=
 |{kind:'RESERVE';id:CompanyId;label:string;origin:CompanyOrigin}
 |{kind:'MARK_READY';id:CompanyId;database:string}
 |{kind:'RENAME';id:CompanyId;label:string};
const fail=():never=>{throw Error('Partition société invalide, non confirmée ou obsolète.');};
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:Record<string,unknown>,keys:string)=>Object.keys(x).sort().join(',')===keys;
export const isCompanyId=(x:unknown):x is CompanyId=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
const label=(x:unknown):x is string=>typeof x==='string'&&x.length>0&&x.length<=80&&x===x.trim()&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(x)&&x.normalize('NFKD').replace(/\p{M}/gu,'').trim().length>0;
const stamp=(x:unknown):x is string=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const origin=(x:unknown):x is CompanyOrigin=>x==='NEW'||x==='LEGACY_DEVICE'||x==='BOUND_BACKUP';
const revision=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
export function companyDatabase(id:unknown):string{if(!isCompanyId(id))return fail();return COMPANY_DB_PREFIX+id}
export const emptyCompanyCatalog=():CompanyCatalog=>({version:1,revision:0,companies:[]});
export function parseCompanyCatalog(raw:unknown):CompanyCatalog{
 if(!obj(raw)||!exact(raw,'companies,revision,version')||raw.version!==1||!revision(raw.revision)||!Array.isArray(raw.companies)||raw.companies.length>MAX_LOCAL_COMPANIES||raw.revision<raw.companies.length)return fail();
 const seen=new Set<string>();let legacy=false,ready=0;const companies:LocalCompany[]=[];
 for(const x of raw.companies){
  if(!obj(x)||!exact(x,'createdAt,id,label,origin,state')||!isCompanyId(x.id)||seen.has(x.id)||!label(x.label)||!stamp(x.createdAt)||!origin(x.origin)||(x.state!=='PENDING'&&x.state!=='READY'))return fail();
  if(x.origin==='LEGACY_DEVICE'){if(legacy)return fail();legacy=true}
  if(x.state==='READY')ready++;
  seen.add(x.id);companies.push({id:x.id,label:x.label,createdAt:x.createdAt,origin:x.origin,state:x.state});
 }
 if(raw.revision<companies.length+ready)return fail();
 return {version:1,revision:raw.revision,companies};
}
/** The caller MUST verify actual destination DB identity and data before MARK_READY, then CAS catalog in a real transaction. */
export function applyCompanyCommand(raw:unknown,expected:number,command:CompanyCommand,acknowledged:unknown,at:string):CompanyCatalog{
 const current=parseCompanyCatalog(raw);
 if(acknowledged!==true||expected!==current.revision||current.revision===Number.MAX_SAFE_INTEGER||!stamp(at)||!obj(command))return fail();
 let companies=[...current.companies];
 if(command.kind==='RESERVE'){
  if(!exact(command,'id,kind,label,origin')||!isCompanyId(command.id)||!label(command.label)||!origin(command.origin)||companies.some(c=>c.id===command.id)||companies.length>=MAX_LOCAL_COMPANIES||(command.origin==='LEGACY_DEVICE'&&companies.length>0)||companies.some(c=>c.origin==='LEGACY_DEVICE'&&c.state==='PENDING'))return fail();
  companies.push({id:command.id,label:command.label,createdAt:at,origin:command.origin,state:'PENDING'});
 }else if(command.kind==='MARK_READY'||command.kind==='RENAME'){
  const old=companies.find(c=>c.id===command.id);
  if(!old||at<old.createdAt)return fail();
  if(command.kind==='MARK_READY'){
   if(!exact(command,'database,id,kind')||old.state!=='PENDING'||command.database!==companyDatabase(old.id))return fail();
   companies=companies.map(c=>c.id===old.id?{...c,state:'READY'}:c);
  }else{
   if(!exact(command,'id,kind,label')||!label(command.label)||old.state!=='READY'||old.label===command.label)return fail();
   companies=companies.map(c=>c.id===old.id?{...c,label:command.label}:c);
  }
 }else return fail();
 return parseCompanyCatalog({version:1,revision:current.revision+1,companies});
}
/** Tab-owned selection. No persisted active company and no auto-selection, even with a single ready company. */
export function selectLocalCompany(raw:unknown,id:unknown,sessionId:unknown,epoch:unknown,acknowledged:unknown):CompanySelection{
 const catalog=parseCompanyCatalog(raw);
 if(acknowledged!==true||!isCompanyId(id)||!isCompanyId(sessionId)||!revision(epoch)||epoch===0||!catalog.companies.some(c=>c.id===id&&c.state==='READY'))return fail();
 return {companyId:id,database:companyDatabase(id),catalogRevision:catalog.revision,sessionId,epoch};
}
/** The caller supplies its live selection; stale completions, another tab, or another partition fail closed. */
export function assertCompanySelection(raw:unknown,reviewed:unknown,live:unknown):CompanySelection{
 const catalog=parseCompanyCatalog(raw);
 if(!obj(reviewed)||!obj(live)||!exact(reviewed,'catalogRevision,companyId,database,epoch,sessionId')||!exact(live,'catalogRevision,companyId,database,epoch,sessionId'))return fail();
 const expected=selectLocalCompany(catalog,live.companyId,live.sessionId,live.epoch,true);
 for(const key of ['companyId','database','catalogRevision','sessionId','epoch'] as const)if(reviewed[key]!==expected[key]||live[key]!==expected[key])return fail();
 return expected;
}
/** Identity check is not an authentication/authorization mechanism. Must use authenticated backup and a bound DB marker. */
export function assertCompanyBinding(expected:unknown,actual:unknown):CompanyId{
 if(!isCompanyId(expected)||actual!==expected)return fail();return expected;
}
export function assertLegacyCompanyAdoption(raw:unknown,id:unknown,acknowledged:unknown):CompanyId{
 const catalog=parseCompanyCatalog(raw);
 if(acknowledged!==true||!isCompanyId(id)||!catalog.companies.some(c=>c.id===id&&c.state==='PENDING'&&c.origin==='LEGACY_DEVICE'))return fail();
 return id;
}

/** Scope downloaded files without changing their contents or the historical commercial number. */
export function companyScopedFilename(repositoryName:string|undefined,filename:string):string{
 if(!repositoryName?.startsWith(COMPANY_DB_PREFIX))return filename;
 const id=repositoryName.slice(COMPANY_DB_PREFIX.length);if(!isCompanyId(id))return fail();
 return id+'-'+filename;
}
