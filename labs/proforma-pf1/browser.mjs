import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const base='cdc6c1541a6034c6d413e62aa82af35e7b5563c5',engine=process.argv[2];
assert(['chromium','webkit'].includes(engine));
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PW_PATH);
assert.equal(execFileSync('git',['merge-base','HEAD',base],{encoding:'utf8'}).trim(),base);
execFileSync('git',['diff','--exit-code',base,'--','src']);
const scratch=fs.mkdtempSync(path.join(process.cwd(),'pf1b-scratch-'));
const rel='/'+path.basename(scratch),origin='http://127.0.0.1:18764';
let b,server;
try{
 fs.cpSync('src',path.join(scratch,'src'),{recursive:true});
 fs.writeFileSync(path.join(scratch,'blank.html'),'<!doctype html><meta charset="utf-8"><title>PF1B isolated</title>');
 function replace(p,from,to){const file=path.join(scratch,'src',p),s=fs.readFileSync(file,'utf8');assert.equal(s.split(from).length,2,'unique anchor '+p+' '+from);fs.writeFileSync(file,s.replace(from,to))}
 replace('domain/types.ts',"['DEVIS','FACTURE','BL','BC']","['DEVIS','FACTURE','BL','BC','PROFORMA']");
 replace('domain/documents.ts',"BL:'BL',BC:'BC'}","BL:'BL',BC:'BC',PROFORMA:'PF'}");
 replace('domain/documents.ts',"DEVIS:0,FACTURE:0,BL:0,BC:0","DEVIS:0,FACTURE:0,BL:0,BC:0,PROFORMA:0");
 replace('domain/documents.ts',"new Set(values).size!==4","new Set(values).size!==DOCUMENT_TYPES.length");
 // Migration experiment only: preserve every existing prefix and baseline; never reset a counter.
 replace('data/backup.ts',"need(DOCUMENT_TYPES.every(t=>str(c.numberingPrefixes[t])",
 "if(!Object.hasOwn(c.numberingPrefixes,'PROFORMA')){const used=new Set(Object.values(c.numberingPrefixes).map(v=>String(v).trim().toUpperCase()));let pf='PF',n=2;while(used.has(pf))pf='PF'+n++;c.numberingPrefixes={...c.numberingPrefixes,PROFORMA:pf};}if(!Object.hasOwn(c.numberingBaseline.lastUsed,'PROFORMA'))c.numberingBaseline={...c.numberingBaseline,lastUsed:{...c.numberingBaseline.lastUsed,PROFORMA:0}};need(DOCUMENT_TYPES.every(t=>str(c.numberingPrefixes[t])");
 replace('data/backup.ts',"DEVIS|FACTURE|BL|BC","DEVIS|FACTURE|BL|BC|PROFORMA");
 // Candidate protection of immutable conditions; input validation is outside this narrow probe.
 replace('data/backup.ts',"'lines','objectMarks','issuerSnapshot'","'lines','objectMarks','issuerSnapshot','proformaTerms'");
 replace('pdf/render.ts',"BC:'BON DE COMMANDE'","BC:'BON DE COMMANDE',PROFORMA:'FACTURE PROFORMA'");
 replace('pdf/render.ts',"ensure(37);const signatureStart=y;","if(d.type==='PROFORMA'){plainBlock('Document proforma - non definitif',left,180,'proforma-notice');if(d.proformaTerms?.remark)plainBlock(d.proformaTerms.remark,left,180,'proforma-remark');}ensure(37);const signatureStart=y;");

 replace('data/repository.ts','DB_VERSION=10','DB_VERSION=11');
 replace('data/repository.ts',"else for(const[n,key]of Object.entries(STORE_KEYS))if(!db.objectStoreNames.contains(n))db.createObjectStore(n,key?{keyPath:key}:undefined);",
 "else for(const[n,key]of Object.entries(STORE_KEYS))if(!db.objectStoreNames.contains(n))db.createObjectStore(n,key?{keyPath:key}:undefined);if(old>0){const st=tx.objectStore('settings'),r=st.get('company');r.onsuccess=()=>{try{if(!r.result)return;const c=r.result;if(!c.numberingPrefixes||!c.numberingBaseline?.lastUsed)throw Error('Réglages invalides');if(!Object.hasOwn(c.numberingPrefixes,'PROFORMA')){const used=new Set(Object.values(c.numberingPrefixes).map(v=>String(v).trim().toUpperCase()));let pf='PF',n=2;while(used.has(pf))pf='PF'+n++;c.numberingPrefixes={...c.numberingPrefixes,PROFORMA:pf}}if(!Object.hasOwn(c.numberingBaseline.lastUsed,'PROFORMA'))c.numberingBaseline.lastUsed.PROFORMA=0;formatNumber('DEVIS',c.numberingBaseline.year,1,c.numberingPrefixes);st.put(c,'company')}catch(e){cancelled=true;tx.abort();reject(e)}}}");
 replace('data/repository.ts',"!['DEVIS','FACTURE','BL','BC'].includes(target)","!['DEVIS','FACTURE','BL','BC','PROFORMA'].includes(target)||((source.type==='PROFORMA'||target==='PROFORMA')&&!((source.type==='PROFORMA'&&target==='FACTURE')||(source.type==='DEVIS'&&target==='PROFORMA')))");
 replace('data/repository.ts',"if(reviewed!==undefined?JSON.stringify(reviewed)!==JSON.stringify(snapshot):candidates.length>0)","if(((source.type==='PROFORMA'||target==='PROFORMA')&&candidates.length>0)||(reviewed!==undefined?JSON.stringify(reviewed)!==JSON.stringify(snapshot):candidates.length>0))");
 replace('data/backup.ts','export function parseBackup(x:unknown):Backup','function parseBackupCore(x:unknown):Backup');
 replace('data/backup.ts','export function exportBackup(repo:Repository):Promise<Backup>','function exportBackupCore(repo:Repository):Promise<Backup>');
 fs.appendFileSync(path.join(scratch,'src/data/backup.ts'),"\nexport function parseBackup(x:any):any{\n if(x?.version===11){if(![3,4,5,6,7,8,9,10].includes(x.baseVersion))throw Error('Base version invalide');const {baseVersion,...rest}=x;const b=parseBackupCore({...rest,version:baseVersion});if(b.version!==baseVersion)throw Error('Base version incohérente');return {...b,baseVersion:b.version,version:11}}\n if(x?.documents?.some((d:any)=>d.type==='PROFORMA'||d.proformaTerms!==undefined)||x?.counters?.some((c:any)=>String(c.key).startsWith('PROFORMA:'))||x?.company?.numberingPrefixes?.PROFORMA!==undefined)throw Error('Proforma hors version 11');\n const b=parseBackupCore(x);return {...b,baseVersion:b.version,version:11};\n}\nexport async function exportBackup(repo:Repository):Promise<any>{const b=await exportBackupCore(repo);return {...b,baseVersion:b.version,version:11}}\n");
 fs.writeFileSync(path.join(scratch,'src/domain/proformaLab.ts'),"\nimport {safeCalculatedTotals,safeMoneyCents} from './finance.ts';\nexport function validateTerms(d:any){\n const t=d.proformaTerms;if(t===undefined)return;\n if(d.type!=='PROFORMA'||!t||typeof t!=='object'||Array.isArray(t)||Object.keys(t).some(k=>!['remark','delay','validity','advance'].includes(k)))throw Error('Conditions proforma invalides');\n for(const [key,max] of [['remark',2000],['delay',200],['validity',200]] as const)if(t[key]!==undefined&&(typeof t[key]!=='string'||t[key].length>max))throw Error('Conditions proforma invalides');\n if(t.advance!==undefined){const a=t.advance,total=safeMoneyCents(safeCalculatedTotals(d).totalTTC);if(!a||Object.keys(a).length!==2||!['FIXED','PERCENT'].includes(a.kind)||!Number.isSafeInteger(a.value)||a.value<0||a.value>(a.kind==='FIXED'?total:10000))throw Error('Avance invalide')}\n}\n");
 for(const p of ['domain/documents.ts','data/backup.ts','data/repository.ts']){
 const file=path.join(scratch,'src',p);
 fs.writeFileSync(file,"import {validateTerms} from '../domain/proformaLab.ts';\n"+fs.readFileSync(file,'utf8'));
 }
 replace('domain/documents.ts',"const issues:string[]=[];","const issues:string[]=[];try{validateTerms(d)}catch(e){issues.push(String(e))};");
 replace('data/backup.ts',"marks(d.objectMarks,d.object);","validateTerms(d);marks(d.objectMarks,d.object);");
 replace('data/repository.ts',"const reviewed=recordSnapshot(expected);if(d.status!=='DRAFT'||d.number||d.payments.length||d.issuerSnapshot!==undefined)throw new Error('Document non modifiable');","validateTerms(d);const reviewed=recordSnapshot(expected);if(d.status!=='DRAFT'||d.number||d.payments.length||d.issuerSnapshot!==undefined)throw new Error('Document non modifiable');");
 server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','18764','--strictPort'],{stdio:'inherit'});
 for(let i=0;i<100;i++){try{if((await fetch(origin+rel+'/blank.html')).ok)break}catch{}if(i===99)throw Error('Vite not ready');await new Promise(r=>setTimeout(r,100))}
 b=await(engine==='webkit'?webkit:chromium).launch();
 const ctx=await b.newContext(),a=await ctx.newPage(),z=await ctx.newPage();
 await Promise.all([a.goto(origin+rel+'/blank.html'),z.goto(origin+rel+'/blank.html')]);
 const name='pf1b-'+Date.now();
 for(const p of [a,z])await p.evaluate(async({rel,name})=>{
 const imp=p=>import(rel+'/src/'+p),O=await import('/src/data/repository.ts'),OD=await import('/src/domain/documents.ts'),OB=await import('/src/data/backup.ts'),OE=await import('/src/data/encryptedBackup.ts');
 const R=await imp('data/repository.ts'),D=await imp('domain/documents.ts'),B=await imp('data/backup.ts'),E=await imp('data/encryptedBackup.ts'),BS=await imp('data/businessState.ts'),A=await imp('domain/accountingPack.ts'),S=await imp('domain/stockDelivery.ts'),SV=await imp('domain/stockValueCommands.ts');
 window.lab={old:new O.Repository(name),repo:new R.Repository(name),OD,OB,OE,D,B,E,BS,A,S,SV};
 },{rel,name});
 const report=[];
 const test=async(n,f)=>{try{await f();report.push({name:n,pass:true});console.log('PASS',engine,n)}catch(e){report.push({name:n,pass:false,error:String(e.stack??e)});console.error('FAIL',n,e)}};
 const call=(p,method,args=[])=>p.evaluate(({method,args})=>window.lab.repo[method](...args),{method,args});
 const baseline=await a.evaluate(async()=>{const {old,OD,OB}=window.lab;const c={...OD.defaultCompany(2026),name:'Synthetic',address:'Rabat'};c.numberingPrefixes.DEVIS='PF';c.numberingBaseline.lastUsed.FACTURE=19;await old.saveCompany(c);const d=OD.newDocument('DEVIS',20,'',new Date('2026-12-01T12:00:00Z'));d.client='Atlas';d.object='Chaises';d.lines[0].designation='Chaises';d.lines[0].quantity=30;d.lines[0].unitPriceHT=300;await old.finalize(d,c);const backup=await OB.exportBackup(old);const db=await old.open();window.oldConnection=db;window.oldClosed=false;db.onversionchange=()=>{window.oldClosed=true;db.close()};return backup});
 let c,pf,quote=baseline.documents[0];
 await test('V10 -> V11 retains documents, original prefix and counters; old connection closed',async()=>{
 c=await call(z,'company');assert.equal(c.numberingPrefixes.DEVIS,'PF');assert.equal(c.numberingPrefixes.PROFORMA,'PF2');assert.equal(c.numberingBaseline.lastUsed.FACTURE,19);assert.deepEqual(await call(z,'listDocuments'),baseline.documents);assert(await a.evaluate(()=>window.oldClosed));assert.equal(await a.evaluate(async()=>{try{await window.lab.old.company();return 'OPEN'}catch(e){return e.name}}),'VersionError');assert.equal(await z.evaluate(async()=>{const db=await window.lab.repo.open();const n=db.version;db.close();return n}),11);
 });
 await test('concurrent quote -> PF reserves exactly one draft and final number',async()=>{
 const r=await Promise.all([call(a,'convert',[quote.id,'PROFORMA']),call(z,'convert',[quote.id,'PROFORMA'])]);assert.equal(r.filter(x=>x.kind==='created').length,1);assert.equal(r.filter(x=>x.kind==='existing').length,1);const d=r.find(x=>x.kind==='created').document,other=r.find(x=>x.kind==='existing');assert.equal(other.documents[0].id,d.id);assert.equal((await call(a,'convert',[quote.id,'PROFORMA',other.snapshot])).kind,'existing');const edited={...d,proformaTerms:{remark:'Avance 30 %',delay:'15 jours',validity:'30 jours',advance:{kind:'PERCENT',value:3000}}};await call(a,'saveDraft',[edited,d]);const f=await Promise.allSettled([call(a,'finalize',[edited,c,edited]),call(z,'finalize',[edited,c,edited])]);assert.equal(f.filter(x=>x.status==='fulfilled').length,1);pf=f.find(x=>x.status==='fulfilled').value;assert.equal(pf.number,'PF2-'+pf.date.slice(0,4)+'-001');assert.equal(pf.payments.length,0);
 });
 await test('no actual payment and no accounting or stock effect',async()=>{
 assert(pf);const x=await a.evaluate(async pf=>{const {repo,A,S,SV,BS}=window.lab;let payment=false,delivery=false;try{await repo.payment(pf.id,{amount:3240,date:pf.date,method:'CASH'},pf)}catch(e){payment=/non encaissable/.test(String(e))}const all=await repo.listDocuments(),day=pf.date,acct=A.accountingPack(all,[],day,day,day),stock=await BS.readBusinessState(repo);try{S.proposeDelivery(stock.profile,stock.stock,SV.emptyStockValueRegister(),{profileRevision:0,stockRevision:0,valueRevision:0},{kind:'DELIVERY',documentId:pf.id,lineId:pf.lines[0].id,movement:{kind:'OUT',id:'m',articleId:'a',date:day,quantityMilli:1000,reason:'test'}},[],all,day)}catch(e){delivery=/non admissible/.test(String(e))}return{payment,delivery,acct,stock}},pf);assert(x.payment&&x.delivery);assert(x.acct.ok);assert.equal(x.acct.pack.sales.length,0);assert.equal(x.acct.pack.receipts.length,0);assert.equal(x.stock.stock.movements.length,0);
 });
 await test('concurrent PF -> invoice draft; reviewed duplicate also refused',async()=>{
 const r=await Promise.all([call(a,'convert',[pf.id,'FACTURE']),call(z,'convert',[pf.id,'FACTURE'])]);assert.equal(r.filter(x=>x.kind==='created').length,1);const d=r.find(x=>x.kind==='created').document,other=r.find(x=>x.kind==='existing');assert(other);assert.equal(d.number,'');assert.deepEqual(d.payments,[]);assert.equal(d.proformaTerms,undefined);assert.equal((await call(a,'convert',[pf.id,'FACTURE',other.snapshot])).kind,'existing');assert.equal((await call(a,'convert',[quote.id,'FACTURE'])).kind,'existing');assert.equal((await call(a,'listDocuments')).filter(x=>x.type==='FACTURE').length,1);
 });
 await test('V11 encrypted roundtrip, V10 reader rejects, tampered finalized terms restore atomic',async()=>{
 const result=await a.evaluate(async pf=>{const {repo,B,E,OB,OE}=window.lab;const pass='synthetic passphrase only';const raw=await B.exportBackup(repo),enc=await E.encryptBackup(raw,pass),dec=await E.decryptBackup(enc,pass);let old=false,oldEncrypted=false,restore=false;try{OB.parseBackup(dec)}catch{old=true}try{await OE.decryptBackup(enc,pass)}catch{oldEncrypted=true}const changed={...raw,documents:raw.documents.map(d=>d.id===pf.id?{...d,proformaTerms:{remark:'modifié'}}:d)};try{await B.restoreBackup(repo,changed,raw)}catch(e){restore=/définitif/.test(String(e))}const current=await B.exportBackup(repo);return{raw,dec,current,old,oldEncrypted,restore}},pf);assert.equal(result.raw.version,11);assert(result.old&&result.oldEncrypted&&result.restore);assert.deepEqual(result.dec.documents,result.raw.documents);assert.deepEqual(result.current.documents,result.raw.documents);assert.equal(result.current.counters.find(x=>x.key==='FACTURE:2026').last,19);
 });
 await test('invalid advance and smuggled PF terms reject before writing',async()=>{
 const result=await a.evaluate(async()=>{const {repo,D}=window.lab;const d=D.newDocument('PROFORMA',20);d.client='Atlas';d.object='Test';d.lines[0].designation='A';d.lines[0].unitPriceHT=100;const count=(await repo.listDocuments()).length;let rejects=0;for(const x of [{...d,proformaTerms:{advance:{kind:'FIXED',value:12001}}},{...d,type:'DEVIS',proformaTerms:{remark:'bad'}},{...d,proformaTerms:{advance:{kind:'PERCENT',value:10001}}}])try{await repo.saveDraft(x)}catch{rejects++}return{count,after:(await repo.listDocuments()).length,rejects}});assert.equal(result.rejects,3);assert.equal(result.count,result.after);
 });
 fs.writeFileSync('pf1b-'+engine+'.json',JSON.stringify({engine,base,scope:'scratch candidate, actual browser IndexedDB; not release-ready',report},null,2));
 console.log('PF1B RESULT',engine,report.filter(x=>x.pass).length,'/',report.length);
 if(report.some(x=>!x.pass))process.exitCode=1;
}finally{if(b)await b.close();if(server)server.kill();fs.rmSync(scratch,{recursive:true,force:true})}
