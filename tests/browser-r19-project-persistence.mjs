import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
const engine=process.argv[2],{chromium,webkit}=createRequire(import.meta.url)(process.env.PW_PATH),out=process.env.PROOF;
fs.mkdirSync(out,{recursive:true});const port=18758,origin='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===99)throw Error('Vite not ready');await new Promise(r=>setTimeout(r,100))}
 browser=await(engine==='webkit'?webkit:chromium).launch();const context=await browser.newContext(),page=await context.newPage();await page.goto(origin);
 const result=await page.evaluate(async()=>{
 const {Repository}=await import('/src/data/repository.ts'),{PROJECTS_KEY,readProjects,mutateProjects}=await import('/src/data/projectRegistry.ts'),{defaultCompany,newDocument}=await import('/src/domain/documents.ts'),{exportBackup,restoreBackup}=await import('/src/data/backup.ts');
 const check=(v,m)=>{if(!v)throw Error(m)},eq=(a,b,m)=>check(JSON.stringify(a)===JSON.stringify(b),m);
 const reject=async(fn,pattern)=>{try{await fn()}catch(e){check(pattern.test(String(e)),String(e));return}throw Error('Expected rejection')};
 const repo=new Repository('r19-b-'+crypto.randomUUID()),other=new Repository(repo.name);
 const ts=new Date().toISOString(),client=(id,name)=>({id,name,company:name,address:'Adresse test',ice:'',ifNumber:'',phone:'',email:'',usageCount:0,createdAt:ts,updatedAt:ts});
 const c1=client('c1','Atlas'),c2=client('c2','Beta');await repo.saveClient(c1);await repo.saveClient(c2);
 const d={...newDocument('DEVIS',20),id:'d1',clientId:'c1',client:'Atlas',object:'Salon'};d.lines[0].designation='Salon';d.lines[0].unitPriceHT=200;await repo.saveDraft(d);
 const core=await exportBackup(repo),create={kind:'PROJECT',command:{kind:'CREATE',id:'p1',clientId:'c1',title:'Salon',description:''}},link={kind:'PROJECT',command:{kind:'LINK',projectId:'p1',documentId:'d1'}},enable={kind:'ENABLE',enabled:true},off={kind:'ENABLE',enabled:false};
 let state=await readProjects(repo);check(!state.enabled&&state.revision===0,'legacy OFF');check(await repo.get('settings',PROJECTS_KEY)===undefined,'read only');
 await reject(()=>mutateProjects(repo,0,create),/désactivé/);
 await reject(()=>repo.put('settings',state,PROJECTS_KEY),/commandes métier/);
 state=await mutateProjects(repo,0,enable);state=await mutateProjects(repo,state.revision,create);state=await mutateProjects(repo,state.revision,link);eq(await readProjects(other),state,'persisted');
 const raw=await repo.get('documents','d1'),counters=await repo.all('counters'),clients=await repo.all('clients');
 await reject(()=>repo.saveDraft({...d,clientId:'c2',client:'Beta'}),/incohérent/);
 await reject(()=>repo.put('documents',{...d,clientId:'c2'}),/incohérent/);
 await reject(()=>repo.deleteDraft('d1'),/incohérent/);
 await reject(()=>repo.removeMemory('clients','c1'),/introuvable/);
 const company={...defaultCompany(),name:'Test',address:'Adresse test'};
 await reject(()=>repo.finalize({...d,clientId:'c2',client:'Beta'},company),/incohérent/);
 eq(await repo.get('documents','d1'),raw,'failed mutations atomic');eq(await repo.all('counters'),counters,'no number consumed');eq(await repo.all('clients'),clients,'clients unchanged');
 state=await mutateProjects(other,state.revision,off);check(!state.enabled,'OFF');check(state.state.links.length===1,'OFF preserves link');
 for(const command of [create,link,{kind:'PROJECT',command:{kind:'UNLINK',projectId:'p1',documentId:'d1'}},{kind:'PROJECT',command:{kind:'STATUS',id:'p1',status:'ARCHIVED'}}])await reject(()=>mutateProjects(repo,state.revision,command),/désactivé/);
 await reject(()=>repo.deleteDraft('d1'),/incohérent/);await reject(()=>repo.removeMemory('clients','c1'),/introuvable/);
 await repo.saveDraft({...d,object:'Salon modifié'});const final=await repo.finalize({...d,object:'Salon modifié'},company);check(final.clientId==='c1'&&final.status==='FINALIZED','core finalization allowed OFF');
 const converted=await repo.convert('d1','FACTURE');check(converted.kind==='created','core conversion allowed OFF');check((await readProjects(repo)).state.links.length===1,'no implicit link');await repo.cancel('d1');check((await readProjects(repo)).state.links.length===1,'cancel keeps link');
 const v7=await exportBackup(repo);check(v7.version===7,'V7 export');eq(v7.projects,state,'V7 registry exact');await reject(()=>restoreBackup(repo,core),/Restauration refusée/);eq(await readProjects(repo),state,'backup guard preserves');
 state=await mutateProjects(repo,state.revision,enable);const race=await Promise.allSettled([mutateProjects(repo,state.revision,off),mutateProjects(other,state.revision,{kind:'PROJECT',command:{kind:'EDIT',id:'p1',title:'Salon 2',description:''}})]);check(race.filter(x=>x.status==='fulfilled').length===1,'CAS race');
 state=await readProjects(repo);if(!state.enabled)state=await mutateProjects(repo,state.revision,enable);
 const draft={...newDocument('DEVIS',20),id:'d2',clientId:'c2',client:'Beta'};await repo.saveDraft(draft);state=await mutateProjects(repo,state.revision,{kind:'PROJECT',command:{kind:'CREATE',id:'p2',clientId:'c2',title:'Deux',description:''}});
 const race2=await Promise.allSettled([mutateProjects(repo,state.revision,{kind:'PROJECT',command:{kind:'LINK',projectId:'p2',documentId:'d2'}}),other.deleteDraft('d2')]);check(race2.filter(x=>x.status==='fulfilled').length===1,'link/delete race');await readProjects(repo);
 const db=await repo.open();check(db.version===7&&db.objectStoreNames.length===5,'unchanged schema');db.close();
 return {pass:true,offDefault:true,offGuards:4,protectedReferences:true,finalizeAtomic:true,coreOff:true,backupV7:true,casRace:true,linkDeleteRace:true,dbVersion:7};
 });assert(result.pass);fs.writeFileSync(out+'/'+engine+'.json',JSON.stringify(result,null,2));console.log('R19_B_PASS',engine,result);
}finally{await browser?.close();server.kill()}
