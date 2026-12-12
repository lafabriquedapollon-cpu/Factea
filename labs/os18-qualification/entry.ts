import {readProjectWorkspace,mutateProjects} from '../../src/data/projectRegistry.ts';
import {admittedExtensionRepository} from '../../src/data/extensionQualificationGate.ts';
import {reviewExtensionRestoreLab,restoreExtensionLab,exportOsLab,readOsAgendaLab,mutateOsReminderLab,reviewOsBackupImpactLab} from '../../src/data/archiveRepository.ts';
import {OsBusinessLabRepository} from '../../src/data/osBusinessLabRepository.ts';
import {localDate} from '../../src/domain/documents.ts';
import {inspectExtensionQualification,reviewExtensionQualification,confirmExtensionMigration,confirmExtensionRecovery} from '../../src/data/extensionQualificationGate.ts';
import {initializeExtensionFixture17,reviewExtensionMigrationLab,migrateExtensionLab,exportExtensionLab,readExtensionTargetsLab,mutateExtensionLab,recoverExtensionLab,restoreExtensionRegistryLab} from '../../src/data/archiveRepository.ts';
import {decryptSimulationBackup,encryptOsBackup,encryptExtensionBackup,decryptExtensionBackup} from '../../src/data/encryptedBackup.ts';
import {parseArchiveBackup,archiveBackupWire} from '../../src/data/archiveBackup.ts';
import {emptyReminderRegistry} from '../../src/domain/osReminderRegistry.ts';
import {storedBusinessState} from '../../src/data/businessState.ts';
import {applyBusinessCommand} from '../../src/domain/businessProfile.ts';
import {recordSnapshot} from '../../src/data/reviewedRecord.ts';
const pass='synthetic-production-release',name='factea-docu-lab-os18-source',fresh='factea-docu-lab-os18-fresh',failed='factea-docu-lab-os18-aborted';
const check=(v:unknown,msg:string)=>{if(!v)throw Error(msg)};
const equal=(a:unknown,b:unknown,msg:string)=>check(recordSnapshot(a)===recordSnapshot(b),msg);
async function rejects(fn:()=>Promise<unknown>,msg:string){let refused=false;try{await fn()}catch{refused=true}check(refused,msg)}
const version=async(n:string)=>(await indexedDB.databases()).find(d=>d.name===n)?.version??0;
async function rawHashes(n:string){
 const db=await new Promise<IDBDatabase>((ok,bad)=>{const r=indexedDB.open(n);r.onupgradeneeded=()=>r.transaction?.abort();r.onerror=()=>bad(r.error);r.onsuccess=()=>ok(r.result)});
 try{const snap=await new Promise<Record<string,unknown[]>>((ok,bad)=>{const names=Array.from(db.objectStoreNames),tx=db.transaction(names,'readonly'),rows:Record<string,unknown[]>={};tx.onabort=()=>bad(tx.error);tx.oncomplete=()=>ok(rows);
 for(const name of names){const s=tx.objectStore(name),k=s.getAllKeys(),v=s.getAll();let left=2;const done=()=>{if(--left===0)rows[name]=k.result.map((key,i)=>[key,v.result[i]])};k.onsuccess=done;v.onsuccess=done}});
 const result:Record<string,string>={};for(const [k,rows] of Object.entries(snap)){const canonical=recordSnapshot(rows);result[k]=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical))),x=>x.toString(16).padStart(2,'0')).join('')}return result
 }finally{db.close()}
}
const oldOpen=(n:string)=>new Promise<void>((ok,bad)=>{const r=indexedDB.open(n,17);r.onerror=()=>bad(r.error);r.onupgradeneeded=()=>r.transaction?.abort();r.onsuccess=()=>{r.result.close();ok()}});
export async function qualify(input:Uint8Array){
 const checks:string[]=[];
 console.log('OS18_PHASE fixture');
 let core=await decryptSimulationBackup(input,pass);
 const parsed=await parseArchiveBackup(core.archive),base=parsed.base.base;
 if(!base.business?.profile.activity){const current=storedBusinessState(base.business,base.catalog),profile=applyBusinessCommand(current.profile,current.profile.revision,{kind:'CONFIGURE',activity:'CRAFT',activityDetail:'',stockEnabled:false},current.stock,base.catalog);
 // The historical nested version must match the newly added business layout.
 const business={...current,profile},legacy=base.contracts?10:business.valuation!==undefined?9:base.costs?8:base.projects?7:base.modules?6:5;
 const updated=base.version===11||base.version===12?{...base,baseVersion:legacy as 5|6|7|8|9|10,business}:{...base,version:legacy as 5|6|7|8|9|10,business};
 const archive=await archiveBackupWire({...parsed.base,base:updated},parsed.archives);const verified=await parseArchiveBackup(archive);
 equal(verified.base.base.business,business,'fixture business roundtrip');check(verified.base.base.business?.profile.activity==='CRAFT','fixture activity configured');core={...core,archive}}
 const v16={version:16 as const,core,reminders:emptyReminderRegistry()},bytes=await encryptOsBackup(v16,pass);
 await rejects(()=>initializeExtensionFixture17('facture-pwa-production-r9',bytes,pass),'production name refused');check(await version('facture-pwa-production-r9')===0,'production DB absent');
 console.log('OS18_PHASE initialize-db17');
 check(await inspectExtensionQualification(name)==='ABSENT','absent admission');await rejects(()=>confirmExtensionRecovery(name,16,bytes,pass,false),'explicit recovery consent');check(await version(name)===0,'no creation without consent');
 await initializeExtensionFixture17(name,bytes,pass);check(await version(name)===17&&await inspectExtensionQualification(name)==='MIGRATE','DB17 migration admission');
 console.log('OS18_PHASE review-migration');
 const before=await rawHashes(name),review=await reviewExtensionQualification(name);await rejects(()=>confirmExtensionMigration(name,review,bytes,pass,false),'explicit migration consent');
 await rejects(()=>migrateExtensionLab(name,{...review,token:'wrong'},bytes,pass),'stale review refused');
 await rejects(()=>migrateExtensionLab(name,review,bytes,'incorrect passphrase'),'wrong password refused');
 await rejects(()=>migrateExtensionLab(name,review,bytes,pass,true),'injected upgrade abort');check(await version(name)===17,'abort keeps DB17');equal(await rawHashes(name),before,'abort preserves DB17');
 console.log('OS18_PHASE commit-migration');
 const migrated=await confirmExtensionMigration(name,review,bytes,pass,true);check(await inspectExtensionQualification(name)==='READY','DB18 admitted');check(await version(name)===18&&migrated.custom.revision===0,'DB18 empty registry');
 const after=await rawHashes(name),{osCustomFields:added,...retained}=after;check(!!added,'custom store added');equal(retained,before,'all historical stores preserved');
 await rejects(()=>oldOpen(name),'native old version rejected');await rejects(()=>initializeExtensionFixture17(name,bytes,pass),'old recovery refuses populated DB18');checks.push('authenticated additive DB17→18, abort and stale review, exact historical stores, native downgrade refusal');
 console.log('OS18_PHASE write-cas');
 const targets=await readExtensionTargetsLab(name),target=targets.contacts[0];if(!targets.activity||!target)throw Error('fixture requires activity and contact');
 const now=new Date().toISOString(),configuration={version:1 as const,id:'synthetic',label:'Qualification',activity:targets.activity,modules:[{module:'contacts' as const,fields:[{id:'ref',label:'Référence',type:'TEXT' as const}]}]};
 const install={kind:'INSTALL' as const,configuration};await mutateExtensionLab(name,0,install,now);
 const value={kind:'VALUE' as const,configurationId:'synthetic',fieldId:'ref',target,value:'SYNTHETIC'};
 await rejects(()=>mutateExtensionLab(name,0,value,now),'stale revision refused');
 const preWrite=await rawHashes(name);await rejects(()=>mutateExtensionLab(name,1,value,now,true),'injected write abort');equal(await rawHashes(name),preWrite,'write abort exact');
 const races=await Promise.allSettled([mutateExtensionLab(name,1,value,now),mutateExtensionLab(name,1,{...value,value:'SECOND'},now)]);
 check(races.filter(x=>x.status==='fulfilled').length===1,'exactly one concurrent writer');const final=await exportExtensionLab(name);check(final.custom.revision===2,'revision two');
 const finalHashes=await rawHashes(name),{osCustomFields:_custom,...finalRetained}=finalHashes;equal(finalRetained,before,'custom writer does not mutate historical data');
 console.log('OS18_PHASE export-recover');
 const backup=await encryptExtensionBackup(final,pass);equal(await decryptExtensionBackup(backup,pass),final,'V17 codec exact');
 await rejects(()=>restoreExtensionRegistryLab(name,2,new Uint8Array(0),pass),'malformed envelope refused');
 const old=await encryptExtensionBackup({...final,custom:{version:1,revision:1,events:final.custom.events.slice(0,1)}},pass);
 await rejects(()=>restoreExtensionRegistryLab(name,2,old,pass),'authenticated old registry refused');
 await rejects(()=>recoverExtensionLab(failed,backup,pass,true),'fresh restore abort');check(await version(failed)===0,'fresh abort no database');
 await confirmExtensionRecovery(fresh,17,backup,pass,true);const recovered=await exportExtensionLab(fresh);equal(recovered.custom,final.custom,'fresh registry exact');equal((await rawHashes(fresh)).osCustomFields,finalHashes.osCustomFields,'fresh store exact');
 await rejects(()=>recoverExtensionLab(fresh,backup,pass),'overwrite refused');
 checks.push('custom write CAS, concurrent single winner, abort exact, V17 authenticated older history refused, fresh V17 restore');
 const from16='factea-docu-lab-os18-from16';await rejects(()=>confirmExtensionRecovery(from16,17,bytes,pass,true),'wrong format refused');check(await version(from16)===0,'wrong format no DB');
 await confirmExtensionRecovery(from16,16,bytes,pass,true);check((await exportExtensionLab(from16)).custom.revision===0,'V16 recovery creates empty registry');
 checks.push('admission states and explicit consent, V16 and V17 fresh recovery');
 console.log('OS18_PHASE runtime-core');
 const repo=await admittedExtensionRepository(name),client=await repo.get<import('../../src/domain/types.ts').Client>('clients',target.id);if(!client)throw Error('Client fixture missing');
 const originalCustom=(await rawHashes(name)).osCustomFields;
 await repo.saveClient({...client,phone:'0600000001'},client);
 const saved=await repo.get<import('../../src/domain/types.ts').Client>('clients',target.id);check(saved?.phone==='0600000001','legacy client write DB18');
 const beforeReject=await rawHashes(name);await rejects(()=>repo.saveClient({...client,phone:'0600000002'},client),'stale client rejected');equal(await rawHashes(name),beforeReject,'stale client exact');
 const limited=new OsBusinessLabRepository(name,128);await rejects(()=>limited.saveClient({...saved!,phone:'0600000003'},saved!),'low budget refused');equal(await rawHashes(name),beforeReject,'budget refusal exact');
 const agenda=await readOsAgendaLab(name,localDate());await mutateOsReminderLab(name,agenda.revision,{kind:'CREATE',id:'runtime-reminder',target:{kind:'CONTACT',id:target.id},delay:{kind:'DATE',date:localDate()},reason:'Qualification DB18'},localDate(),new Date().toISOString(),false,target);
 check((await readOsAgendaLab(name,localDate())).urgent>agenda.urgent,'legacy agenda read/write DB18');equal((await rawHashes(name)).osCustomFields,originalCustom,'legacy commands preserve custom history');
 await rejects(()=>exportOsLab(name),'old V16 export denied');await rejects(()=>reviewOsBackupImpactLab(name,bytes,pass),'old V16 restore denied');
 const runtime=await exportExtensionLab(name),runtimeCopy=await encryptExtensionBackup(runtime,pass),reviewed=await reviewExtensionRestoreLab(name,runtimeCopy,pass),preRestore=await rawHashes(name);
 await rejects(()=>restoreExtensionLab(name,runtimeCopy,pass,reviewed.review,true),'full restore abort');equal(await rawHashes(name),preRestore,'full restore rollback exact');
 await restoreExtensionLab(name,runtimeCopy,pass,reviewed.review);equal(await rawHashes(name),preRestore,'full V17 identical restore exact');
 checks.push('legacy client and reminder commands on DB18, CAS and budget refusal, custom store immutable, V16 paths blocked, full V17 restore and abort');
 // Explicit synthetic fixtures for contextual B3 UI, after historical runtime assertions.
 const t=new Date().toISOString(),clientId='os18-ui-client',otherId='os18-ui-other',projectId='os18-ui-project';
 for(const [id,label] of [[clientId,'Qualification champs client'],[otherId,'Qualification champs autre']])await repo.saveClient({id,name:label,company:'',address:'',ice:'',ifNumber:'',phone:'',email:'',usageCount:0,createdAt:t,updatedAt:t},null);
 let ps=await readProjectWorkspace(repo);if(!ps.registry.enabled)await mutateProjects(repo,ps.registry.revision,{kind:'ENABLE',enabled:true});ps=await readProjectWorkspace(repo);
 await mutateProjects(repo,ps.registry.revision,{kind:'PROJECT',command:{kind:'CREATE',id:projectId,clientId,title:'Qualification champs dossier',description:''}});
 return {status:'PASS',checks,version:await version(name),revision:final.custom.revision,historicalStores:Object.keys(before).length};
}
declare global {interface Window {qualifyOs18?:typeof qualify;os18Hashes?:typeof rawHashes;os18Export?:typeof exportExtensionLab}}
if(import.meta.env.MODE==='os18-qualification'&&location.origin==='http://127.0.0.1:4196'){window.qualifyOs18=qualify;window.os18Hashes=rawHashes;window.os18Export=exportExtensionLab;}
