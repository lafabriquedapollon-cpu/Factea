import {recoverCompanyCatalogEntryLab} from '../../src/data/archiveRepository.ts';
import {parseCompanyBackup} from '../../src/data/companyBackup.ts';
import {CompanySession} from '../../src/domain/osCompanySession.ts';
import {createBlankCompanyLab} from '../../src/data/archiveRepository.ts';
import {readLocalCompanyCatalogLab,mutateCompanyCatalogLab} from '../../src/data/companyCatalogLab.ts';
import {companyDatabase} from '../../src/domain/osCompanyCatalog.ts';
import {provisionCompanyLab,admitCompanySelectionLab,exportCompanyLab,reviewCompanyRestoreLab,restoreCompanyLab} from '../../src/data/archiveRepository.ts';
import {encryptCompanyBackup} from '../../src/data/encryptedBackup.ts';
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

 console.log('OS18_PHASE company-partition');
 const ca='11111111-1111-4111-8111-111111111111',cb='22222222-2222-4222-8222-222222222222',session='33333333-3333-4333-8333-333333333333',na=companyDatabase(ca),nb=companyDatabase(cb),source=await exportExtensionLab(name),sourceHash=await rawHashes(name),secret=await encryptExtensionBackup(source,pass),bCopy=await encryptCompanyBackup({version:18,companyId:cb,core:source},pass);
 const empty=await readLocalCompanyCatalogLab();check(empty.revision===0,'empty catalog');check(!(await indexedDB.databases()).some(d=>d.name==='factea-local-company-catalog-v1'),'read absent catalog no creation');
 let cat=await mutateCompanyCatalogLab(0,{kind:'RESERVE',id:ca,label:'Qualification société',origin:'LEGACY_DEVICE'},true,t);
 await rejects(()=>admitCompanySelectionLab(ca,session,1,true),'pending refused');await rejects(()=>provisionCompanyLab(ca,cat.revision,17,secret,pass,false,t),'no consent');await rejects(()=>recoverExtensionLab(na,secret,pass),'unbound creation denied');
 await rejects(()=>provisionCompanyLab(ca,cat.revision,17,secret,pass,true,t,true),'injected provision abort');check(await version(na)===0,'abort no company DB');equal(await readLocalCompanyCatalogLab(),cat,'pending catalog preserved');
 cat=await provisionCompanyLab(ca,cat.revision,17,secret,pass,true,t);check(cat.companies[0].state==='READY','A ready');
 cat=await mutateCompanyCatalogLab(cat.revision,{kind:'RESERVE',id:cb,label:'Qualification société',origin:'BOUND_BACKUP'},true,t);
 await rejects(()=>provisionCompanyLab(cb,cat.revision,18,new Uint8Array(0),pass,true,t),'invalid copy refused');
 cat=await provisionCompanyLab(cb,cat.revision,18,bCopy,pass,true,t);check(cat.companies.every(c=>c.state==='READY'),'two ready companies');
 const sa=await admitCompanySelectionLab(ca,session,1,true),sb=await admitCompanySelectionLab(cb,session,2,true),wa=await exportCompanyLab(sa,sa),wb=await exportCompanyLab(sb,sb);check(wa.companyId===ca&&wb.companyId===cb,'bound export identities');
 const ha=await rawHashes(na),hb=await rawHashes(nb),{osCompanyBinding:ma,...ac}=ha,{osCompanyBinding:mb,...bc}=hb;check(ma!==mb,'different physical markers');equal(ac,bc,'identical historical records/IDs/counters across separate DBs');
 const ra=new OsBusinessLabRepository(na),rb=new OsBusinessLabRepository(nb),clientA=await ra.get<import('../../src/domain/types.ts').Client>('clients',clientId),clientB=await rb.get<import('../../src/domain/types.ts').Client>('clients',clientId);check(!!clientA&&!!clientB,'same client id present');
 await ra.saveClient({...clientA!,phone:'0600999999'},clientA!);check((await ra.get<import('../../src/domain/types.ts').Client>('clients',clientId))?.phone==='0600999999','A changed');equal(await rawHashes(nb),hb,'B byte exact after A write');
 await rejects(()=>exportCompanyLab(sa,sb),'stale company selection rejected');await rejects(()=>exportExtensionLab(na),'unbound export denied');await rejects(()=>reviewExtensionRestoreLab(na,secret,pass),'unbound restore denied');
 const changed=await exportCompanyLab(sa,sa),aCopy=await encryptCompanyBackup(changed,pass),preA=await rawHashes(na);
 await rejects(()=>reviewCompanyRestoreLab(sb,sb,aCopy,pass),'cross company authenticated restore denied');equal(await rawHashes(nb),hb,'B unchanged after cross restore');
 const reviewedA=await reviewCompanyRestoreLab(sa,sa,aCopy,pass);await rejects(()=>restoreCompanyLab(reviewedA,sb,aCopy,pass,true),'selection mismatch restore denied');await rejects(()=>restoreCompanyLab(reviewedA,sa,aCopy,pass,true,true),'restore abort');equal(await rawHashes(na),preA,'A restore rollback exact');
 await restoreCompanyLab(reviewedA,sa,aCopy,pass,true);equal(await rawHashes(na),preA,'same partition restore exact incl marker');equal(await rawHashes(nb),hb,'B still exact');equal(await rawHashes(name),sourceHash,'legacy source intact');
 const outcomes=await Promise.allSettled([mutateCompanyCatalogLab(cat.revision,{kind:'RENAME',id:ca,label:'A'},true,t),mutateCompanyCatalogLab(cat.revision,{kind:'RENAME',id:cb,label:'B'},true,t)]);check(outcomes.filter(x=>x.status==='fulfilled').length===1,'catalog concurrent single winner');await rejects(()=>exportCompanyLab(sa,sa),'old catalog revision refused');
 checks.push('real separate company DBs, identical IDs/counters, immutable markers, pending abort, authenticated V18 cross refusal, isolated write and restore, catalog CAS, source untouched');
 console.log('OS18_PHASE company-blank');
 const cc='44444444-4444-4444-8444-444444444444',nc=companyDatabase(cc);
 cat=await readLocalCompanyCatalogLab();cat=await mutateCompanyCatalogLab(cat.revision,{kind:'RESERVE',id:cc,label:'Société vierge',origin:'NEW'},true,t);
 await rejects(()=>createBlankCompanyLab(cc,cat.revision,false,t),'blank consent refused');await rejects(()=>createBlankCompanyLab(cc,cat.revision,true,t,'DB_ABORT'),'blank transaction abort');check(await version(nc)===0,'blank abort no database');
 await rejects(()=>createBlankCompanyLab(cc,cat.revision,true,t,'AFTER_DB'),'interruption after DB commit');check(await version(nc)===18,'blank DB exists');equal(await readLocalCompanyCatalogLab(),cat,'catalog remains pending');await rejects(()=>admitCompanySelectionLab(cc,session,3,true),'pending blank inaccessible');
 const interrupted=await rawHashes(nc);cat=await createBlankCompanyLab(cc,cat.revision,true,t);equal(await rawHashes(nc),interrupted,'resume exact without overwrite');
 const sc=await admitCompanySelectionLab(cc,session,3,true),blank=await exportCompanyLab(sc,sc),bp=(await parseArchiveBackup(blank.core.core.core.archive)).base.base;
 check(!bp.documents.length&&!bp.clients.length&&!bp.catalog.length&&!bp.company.name&&!bp.company.onboardingCompleted&&bp.counters.every(c=>c.last===0)&&blank.core.custom.revision===0&&blank.core.core.reminders.revision===0&&blank.core.core.core.simulations.revision===0,'blank contains no source data');
 const rescueA=await admitCompanySelectionLab(ca,session,4,true),rescueWire=await exportCompanyLab(rescueA,rescueA);
 equal(await rawHashes(nb),hb,'B unaffected by blank');equal(await rawHashes(name),sourceHash,'legacy unaffected by blank');
 checks.push('blank company explicit creation, abort, interrupted PENDING exact resume, empty identity/records/registries and zero counters');
 // Return only synthetic company data to browser harness, for independent rescue checks.
 Object.assign(window,{osCompanyRecoveryFixture:{id:ca,wire:rescueWire,hash:await rawHashes(na),blankId:cc,blankHash:await rawHashes(nc)}});

 return {status:'PASS',checks,version:await version(name),revision:final.custom.revision,historicalStores:Object.keys(before).length};
}
declare global {interface Window {qualifyOs18?:typeof qualify;os18Hashes?:typeof rawHashes;os18Export?:typeof exportExtensionLab}}
if(import.meta.env.MODE==='os18-qualification'&&location.origin==='http://127.0.0.1:4196'){window.qualifyOs18=qualify;window.os18Hashes=rawHashes;window.os18Export=exportExtensionLab;}

/** Synthetic bench only: simulate loss of the dedicated catalog, never business DB deletion. */
async function qualifyCatalogLoss(input:Uint8Array){
 const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',blank='44444444-4444-4444-8444-444444444444',session='66666666-6666-4666-8666-666666666666',name=companyDatabase(id),at=new Date().toISOString();
 const cat=await readLocalCompanyCatalogLab();check(cat.companies.length===3,'synthetic catalog expected');
 const hashes=await Promise.all([id,other,blank].map(x=>rawHashes(companyDatabase(x))));
 await new Promise<void>((ok,bad)=>{const r=indexedDB.deleteDatabase('factea-local-company-catalog-v1');r.onsuccess=()=>ok();r.onerror=()=>bad(r.error);r.onblocked=()=>bad(Error('Synthetic catalog blocked'))});
 check((await readLocalCompanyCatalogLab()).revision===0,'catalog absent');await rejects(()=>mutateCompanyCatalogLab(0,{kind:'RESERVE',id:'88888888-8888-4888-8888-888888888888',label:'Double adoption',origin:'LEGACY_DEVICE'},true,at),'legacy adoption blocked by orphan DBs');check((await readLocalCompanyCatalogLab()).revision===0,'orphan guard no catalog write');await rejects(()=>admitCompanySelectionLab(id,session,1,true),'orphan cannot enter app');
 await rejects(()=>recoverCompanyCatalogEntryLab(other,'Wrong',0,input,pass,true,at),'wrong UUID before catalog write');await rejects(()=>recoverCompanyCatalogEntryLab(id,'A',0,input,pass,false,at),'recovery consent');
 check((await readLocalCompanyCatalogLab()).revision===0,'no reservation on wrong identity/consent');
 const restored=await recoverCompanyCatalogEntryLab(id,'Société récupérée',0,input,pass,true,at);check(restored.companies.length===1&&restored.companies[0].state==='READY','recovered one catalog entry');
 const coordinator=new CompanySession(session),selection=await coordinator.switchTo(id,true,admitCompanySelectionLab),actual=await coordinator.run(readLocalCompanyCatalogLab,s=>exportCompanyLab(s,s)),original=await import('../../src/data/encryptedBackup.ts').then(m=>m.decryptCompanyBackup(input,pass));
 check(actual.companyId===original.companyId,'recovered authenticated identity');const size=new TextEncoder().encode(JSON.stringify(actual)).length;
 await parseCompanyBackup(actual,size);await rejects(()=>parseCompanyBackup(actual,size-1),'V18 envelope budget boundary');
 const repo=new OsBusinessLabRepository(selection.database,128),client=await repo.get<import('../../src/domain/types.ts').Client>('clients','os18-ui-client');if(!client)throw Error('fixture client absent');
 await rejects(()=>repo.saveClient({...client,phone:'0600000099'},client),'bound budget refusal');
 let release!:()=>void,start!:()=>void;const wait=new Promise<void>(r=>release=r),started=new Promise<void>(r=>start=r);
 const inFlight=coordinator.run(readLocalCompanyCatalogLab,async s=>{start();await wait;return exportCompanyLab(s,s)});await started;await rejects(()=>coordinator.switchTo(other,true,admitCompanySelectionLab),'switch in-flight denied');release();await inFlight;coordinator.close();
 await rejects(()=>recoverCompanyCatalogEntryLab(id,'Société récupérée',restored.revision,input,pass,true,at),'ready duplicate refused');
 for(let i=0;i<3;i++)equal(await rawHashes(companyDatabase([id,other,blank][i])),hashes[i],'catalog recovery leaves company bytes exact');
 return {status:'PASS',checks:['catalog loss simulated only on synthetic registry, V18 rescue copy restores exact existing A, wrong UUID/consent refused, orphan B/C remain untouched','bound budget exact envelope and low-budget command refusal','unbound legacy adoption refused after catalog loss while partitions exist','session switch blocked while operation in flight'],id,hash:hashes[0]};
}
async function setSyntheticMarker(id:string,value:string){
 const db=await new Promise<IDBDatabase>((ok,bad)=>{const r=indexedDB.open(companyDatabase(id));r.onupgradeneeded=()=>r.transaction?.abort();r.onerror=()=>bad(r.error);r.onsuccess=()=>ok(r.result)});
 try{await new Promise<void>((ok,bad)=>{const tx=db.transaction('osCompanyBinding','readwrite');tx.objectStore('osCompanyBinding').put(value,'identity-v1');tx.oncomplete=()=>ok();tx.onabort=()=>bad(tx.error)})}finally{db.close()}
}
async function rejectCorruptMarker(id:string){
 const s='77777777-7777-4777-8777-777777777777';
 await rejects(()=>admitCompanySelectionLab(id,s,1,true),'corrupt marker admission refused');
 const r=new OsBusinessLabRepository(companyDatabase(id));await rejects(()=>r.get('clients','os18-ui-client'),'corrupt marker business read refused');
}
if(import.meta.env.MODE==='os18-qualification'&&location.origin==='http://127.0.0.1:4196')Object.assign(window,{qualifyCatalogLoss,setSyntheticMarker,rejectCorruptMarker});

if(import.meta.env.MODE==='os18-qualification'&&location.origin==='http://127.0.0.1:4196')Object.assign(window,{
 os18LegacyV16:async(n:string)=>encryptOsBackup((await exportExtensionLab(n)).core,pass),
 os18RenameCompany:async(id:string)=>{const cat=await readLocalCompanyCatalogLab();return mutateCompanyCatalogLab(cat.revision,{kind:'RENAME',id,label:'Renommée qualification'},true,new Date().toISOString())}
});
