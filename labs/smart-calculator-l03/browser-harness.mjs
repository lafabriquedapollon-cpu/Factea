import {runAuthority} from './authority-tests.mjs';
import authorityFixtures from './authority.generated.json';
import numericFixtures from './numeric.generated.json';
import {checkExtra} from './admission-extra.mjs';
import {engines} from './engine.mjs';
import {plan} from './plans.mjs';
import fixtures from './fixtures.generated.json';
import {defaultCompany,newDocument} from '../../src/domain/documents.ts';
import {DocumentVersionLabRepository} from '../../src/data/documentVersionRepository.ts';
import {ArchiveLabRepository} from '../../src/data/archiveLabRepository.ts';
import {exportUnifiedBackup} from '../../src/data/backup.ts';
import {documentVersionBackupWire} from '../../src/data/documentVersionBackup.ts';
import {initializeArchiveLab,exportArchiveLab,archiveLabVersion} from '../../src/data/archiveRepository.ts';
import {archiveEntries,archiveWireContent,archiveBackupWire} from '../../src/data/archiveBackup.ts';
import {encryptArchiveBackup,decryptArchiveBackup} from '../../src/data/encryptedBackup.ts';
import {recordSnapshot} from '../../src/data/reviewedRecord.ts';
import {readCostWorkspace,mutateCosts} from '../../src/data/costRegistry.ts';
import {readStockValueWorkspace} from '../../src/data/businessState.ts';
const ROOT='factea-docu-lab-u3c-sc-browser',DB=ROOT+'-db',SIDE=ROOT+'-side',PASS='Synthetic SC QA only passphrase';
const ok=(x,msg='assertion failed')=>{if(!x)throw Error(msg)};
const eq=(a,b,msg='mismatch')=>ok(recordSnapshot(a)===recordSnapshot(b),msg);
const reject=async(fn,pattern)=>{try{await fn()}catch(e){ok(pattern.test(String(e)),'unexpected rejection '+String(e));return}throw Error('expected rejection '+pattern)};
const strip=r=>Object.fromEntries(Object.entries(r).map(([id,{value,unit,certainty}])=>[id,{value,unit,certainty}]));
const inp=(id,value,unit='1',source)=>({id,value,unit,certainty:value===null?'UNKNOWN':'CONFIRMED',...(source?{source}:{})});
const nd=(id,op,args,stage='custom')=>({id,op,args,stage});
const checked=(key,p,confirmed)=>{ok(confirmed===true,'EXPLICIT_VALIDATION_REQUIRED');const r=engines[key](p);ok(Object.values(r).every(x=>x.certainty==='CONFIRMED'),'UNCONFIRMED_RESULT');return r};
function sideOpen(name){
 ok(name.startsWith(ROOT+'-side'),'isolated sidecar required');
 return new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>{r.result.createObjectStore('state').add({schema:1,rev:0,drafts:{},validated:[]},'main')};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('sidecar blocked'));r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();resolve(r.result)}})
}
async function sideTx(name,mode,fn){
 const db=await sideOpen(name);
 try{return await new Promise((resolve,reject)=>{const tx=db.transaction('state',mode),store=tx.objectStore('state'),r=store.get('main');let result,cause;tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(cause??tx.error??Error('sidecar abort'));r.onsuccess=()=>{try{result=fn(r.result,store)}catch(e){cause=e;tx.abort()}}})}finally{db.close()}
}
const readSide=name=>sideTx(name,'readonly',s=>s);
const changeSide=(name,rev,fn)=>sideTx(name,'readwrite',(s,store)=>{ok(s.rev===rev,'STALE_REVISION');const next=fn(structuredClone(s));next.rev=s.rev+1;store.put(next,'main');return next});
const saveDraft=(name,rev,key,p)=>changeSide(name,rev,s=>{s.drafts[key]={p,result:engines[key](p)};return s});
const validateDraft=(name,rev,key,confirmed)=>changeSide(name,rev,s=>{const d=s.drafts[key];ok(d,'NO_DRAFT');const result=checked(key,d.p,confirmed);s.validated.push({key,revision:s.rev+1,p:d.p,result});return s});
function checkSide(s){ok(s?.schema===1&&Number.isSafeInteger(s.rev)&&s.rev>=0&&Array.isArray(s.validated),'SIDE_SCHEMA');let last=0;for(const v of s.validated){ok(v.revision>last&&v.revision<=s.rev&&Object.hasOwn(engines,v.key),'SIDE_REVISION');last=v.revision;eq(checked(v.key,v.p,true),v.result,'SIDE_RESULT_TAMPER')}for(const [key,d] of Object.entries(s.drafts)){ok(Object.hasOwn(engines,key),'SIDE_ENGINE');eq(engines[key](d.p),d.result,'SIDE_DRAFT_TAMPER')}return s}
async function restoreSide(name,s){checkSide(s);return sideTx(name,'readwrite',(old,store)=>{ok(old.rev===0&&old.validated.length===0&&Object.keys(old.drafts).length===0,'SIDE_NOT_EMPTY');store.put(s,'main');return s})}
function exactCents(n){ok(Number.isSafeInteger(n)&&n>=0,'COST');return String(Math.floor(n/100))+'.'+String(n%100).padStart(2,'0')}
async function referencePlan(repo){
 const w=await readCostWorkspace(repo),r=w.registry.history.rates.find(x=>x.id==='scRate');ok(r?.certainty==='CONFIRMED'&&r.unitCostCents===1234&&r.unit==='kg','R20 source absent');
 const stock=await readStockValueWorkspace(repo),article=stock.catalog.find(x=>x.id==='scItem');
 ok(article?.lastUnitPriceHT===999&&article.unit==='kg','catalog source mismatch');
 ok(stock.state.valuation===undefined,'unexpected valuation; cannot infer cost from price');
 return {inputs:[inp('qty','3','kg'),inp('unitCost',exactCents(r.unitCostCents),'MAD/kg','scRate')],nodes:[nd('cost','MUL',['qty','unitCost'],'transform')],outputs:['cost']};
}
function allOracle(){
 const out={A:0,B:0,C:0};
 for(const f of fixtures){const p=plan(f);for(const [key,fn] of Object.entries(engines)){eq(strip(fn(p)),f.expected,f.id+' '+key);out[key]++}}
 return out
}
function perf(){
 const n=500,p={inputs:[inp('seed','0.01','MAD')],nodes:[],outputs:[]};
 let prev='seed';for(let i=0;i<n;i++){const id='n'+i;p.nodes.push(nd(id,'ADD',[prev,'seed']));prev=id}p.outputs=[prev];
 const keys=Object.keys(engines),samples=Object.fromEntries(keys.map(k=>[k,[]]));for(let i=0;i<5;i++)for(const k of keys)engines[k](p);
 for(let i=0;i<25;i++)for(let j=0;j<keys.length;j++){const k=keys[(i+j)%keys.length],t=performance.now();engines[k](p);samples[k].push(performance.now()-t)}
 return Object.fromEntries(keys.map(k=>{const sorted=samples[k].sort((a,b)=>a-b),p95=sorted[Math.ceil(sorted.length*.95)-1];ok(p95<=100,'BROWSER_BUDGET '+k);return[k,{p50ms:sorted[12],p95ms:p95,maxms:sorted.at(-1)}]}))
}
// Minimal authority/partition probe, NOT complete ledger integration.
function ledger(entries,uses){
 const by=new Map(),source=new Set();
 for(const e of entries){ok(typeof e.id==='string'&&typeof e.source==='string'&&!by.has(e.id)&&!source.has(e.source)&&/^(0|[1-9]\d*)$/.test(e.cents),'LEDGER_IDENTITY');source.add(e.source);by.set(e.id,BigInt(e.cents))}
 const consumed=new Map(),keys=new Set();let total=0n;
 for(const u of uses){const k=JSON.stringify([u.id,u.bucket]);ok(by.has(u.id)&&!keys.has(k)&&/^(0|[1-9]\d*)$/.test(u.cents),'LEDGER_DUPLICATE');keys.add(k);const n=BigInt(u.cents);consumed.set(u.id,(consumed.get(u.id)??0n)+n);total+=n}
 for(const [id,n] of by)ok(consumed.get(id)===n,'LEDGER_CONSERVATION');return total.toString()
}
async function runOnline(){
 const checks=[],check=async(name,fn)=>{await fn();checks.push(name);console.log('SC_BROWSER_CHECK '+name)};
 let before,p,oracles,authorityReport;
 await check('authoritative cost ledger 240 cases per architecture',()=>{authorityReport=runAuthority(authorityFixtures)});
 await check('oracle 282 cases per architecture',()=>{oracles=allOracle();eq(oracles,{A:282,B:282,C:282})});
 await check('synthetic DB14 to DB15 and native PDF archive',async()=>{
  const seed=new DocumentVersionLabRepository(ROOT+'-seed'),company={...defaultCompany(),name:'SC SYNTHETIC QA',address:'Rabat',onboardingCompleted:true};
  await seed.put('settings',company,'company');const now=new Date().toISOString();
  await seed.put('catalog',{id:'scItem',designation:'SC synthetic article',unit:'kg',lastUnitPriceHT:999,vatRate:20,usageCount:0,createdAt:now,updatedAt:now});
  let w=await readCostWorkspace(seed);await mutateCosts(seed,w,{kind:'ENABLE',enabled:true});w=await readCostWorkspace(seed);
  await mutateCosts(seed,w,{kind:'HISTORY',command:{kind:'ADD_RATE',rate:{id:'scRate',articleId:'scItem',unit:'kg',kind:'PRODUCT',effectiveDate:now.slice(0,10),unitCostCents:1234,certainty:'CONFIRMED',source:'Synthetic QA rate'}}});
  const draft={...newDocument('FACTURE',20),client:'CLIENT SYNTHETIC',object:'SC QA',lines:[{id:'scLine',designation:'SC article',unit:'kg',quantity:3,unitPriceHT:999,vatRate:20,discountPercent:0}]};
  const issued=await seed.finalize(draft,await seed.company()),prefix=await exportUnifiedBackup(seed),wire=documentVersionBackupWire(prefix.base,prefix.versions);
  await initializeArchiveLab(wire,DB);const entry=archiveEntries(prefix).find(x=>x.entry.document.id===issued.id)?.entry;ok(entry,'missing native version');
  await archiveLabVersion(DB,issued.id,1,recordSnapshot(entry),recordSnapshot(issued));
  before=await exportArchiveLab(DB);ok(before.version===14&&before.archives.length===1,'archive absent');
  const dbs=await indexedDB.databases();ok(dbs.some(x=>x.name===DB&&x.version===15),'DB15 absent');
 });
 const repo=new ArchiveLabRepository(DB);
 await check('R20 source adapter, R21 read and exact cost',async()=>{p=await referencePlan(repo);for(const fn of Object.values(engines)){const v=fn(p).cost;ok(v.value==='1851/50'&&v.unit==='MAD'&&v.certainty==='CONFIRMED'&&v.sources.join()==='scRate','incorrect cost provenance')}});
 await check('unsupported SC settings key rejected atomically by actual DB15',async()=>{
  await reject(()=>repo.transaction(['settings'],'readwrite',(tx,set)=>{tx.objectStore('settings').put({synthetic:true},'sc-proto-unknown');set(undefined)}),/réglage inconnu/);
  ok(archiveWireContent(await exportArchiveLab(DB))===archiveWireContent(before),'DB changed after refusal');
 });
 await check('legacy V14 encrypted backup and fresh DB15 restore',async()=>{
  const enc=await encryptArchiveBackup(before,PASS);await reject(()=>decryptArchiveBackup(enc,'wrong synthetic phrase'),/incorrecte|altérée/);
  const parsed=await decryptArchiveBackup(enc,PASS),wire=await archiveBackupWire(parsed.base,parsed.archives);
  await initializeArchiveLab(wire,ROOT+'-restored');ok(archiveWireContent(await exportArchiveLab(ROOT+'-restored'))===archiveWireContent(before),'restored archive mismatch');
 });
 await check('prototype sidecar explicit validation, CAS, immutable history',async()=>{
  let s=await readSide(SIDE);for(const k of Object.keys(engines)){s=await saveDraft(SIDE,s.rev,k,p);await reject(()=>validateDraft(SIDE,s.rev,k,false),/EXPLICIT_VALIDATION_REQUIRED/);s=await validateDraft(SIDE,s.rev,k,true)}
  const frozen=recordSnapshot(s.validated);const next=structuredClone(p);next.inputs[0].value='4';
  const races=await Promise.allSettled([saveDraft(SIDE,s.rev,'A',next),saveDraft(SIDE,s.rev,'A',next)]);ok(races.filter(x=>x.status==='fulfilled').length===1&&races.filter(x=>x.status==='rejected').length===1,'CAS failure');
  s=await readSide(SIDE);ok(recordSnapshot(s.validated)===frozen,'validated history mutated');
  const unknown=structuredClone(p);unknown.inputs[0].value=null;unknown.inputs[0].certainty='UNKNOWN';s=await saveDraft(SIDE,s.rev,'B',unknown);await reject(()=>validateDraft(SIDE,s.rev,'B',true),/UNCONFIRMED_RESULT/);
  s=await saveDraft(SIDE,s.rev,'B',p);const roundtrip=JSON.parse(JSON.stringify(s));eq(await restoreSide(ROOT+'-side-copy',roundtrip),s);
  const tampered=structuredClone(s);tampered.validated[0].result.cost.value='0/1';await reject(()=>restoreSide(ROOT+'-side-bad',tampered),/SIDE_RESULT_TAMPER/);
 });
 await check('ledger partition probe and unrestricted ADD diagnostic',async()=>{
  const e=[{id:'charge',source:'invoice-line',cents:'101'}],u=[{id:'charge',bucket:'a',cents:'51'},{id:'charge',bucket:'b',cents:'50'}];ok(ledger(e,u)==='101');
  await reject(()=>Promise.resolve(ledger(e,[...u,u[0]])),/LEDGER_DUPLICATE/);await reject(()=>Promise.resolve(ledger(e,[u[0]])),/LEDGER_CONSERVATION/);
  const dup={inputs:[inp('a','10','MAD','charge')],nodes:[nd('out','ADD',['a','a'])],outputs:['out']};
  for(const fn of Object.values(engines)){ok(fn(dup).out.value==='20/1','unexpected diagnostic behavior');await reject(()=>Promise.resolve(fn({...dup,nodes:[nd('out','SUM_COST',['a','a'])]})),/DOUBLE_COUNT/)}
 });
 await check('actual DB15 untouched, archive and cost proof retained',async()=>{ok(archiveWireContent(await exportArchiveLab(DB))===archiveWireContent(before),'DB15 changed');eq(await referencePlan(repo),p)});
 return {checks,oracles,authority:authorityReport,extra:checkExtra(authorityFixtures,numericFixtures),performance:perf(),db15Content:archiveWireContent(before),stage:'feasibility only',gap:'typed authoritative cost-ledger integration not qualified; sidecar not integrated V14'};
}
async function runOffline(expectedContent){
 const repo=new ArchiveLabRepository(DB),wire=await exportArchiveLab(DB);ok(archiveWireContent(wire)===expectedContent,'offline DB changed');
 const s=checkSide(await readSide(SIDE));ok(s.validated.length===3,'offline history count');
 const p=await referencePlan(repo);for(const fn of Object.values(engines))ok(fn(p).cost.value==='1851/50','offline adapter mismatch');
 return {oracles:allOracle(),authority:runAuthority(authorityFixtures),extra:checkExtra(authorityFixtures,numericFixtures),validated:s.validated.length,performance:perf(),db15Unchanged:true};
}
window.scQA={runOnline,runOffline};
