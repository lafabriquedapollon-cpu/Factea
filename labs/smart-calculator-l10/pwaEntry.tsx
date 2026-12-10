// Isolated test application. Never import into the commercial entrypoint.
import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import {SmartCalculatorLab} from '../../src/components/SmartCalculatorLab.tsx';
import {App} from '../../src/App.tsx';
import {SimulationMigrationGate} from './SimulationMigrationGate.tsx';
import {SmartAssistant} from '../../src/components/SmartAssistant.tsx';
import {SimulationLabRepository} from '../../src/data/simulationLabRepository.ts';
import {scQualificationOrigin,initializeArchiveLab,archiveLabVersion,exportArchiveLab,reviewSimulationMigration,migrateSimulationLab,exportSimulationLab,mutateSimulationLab,initializeSimulationLab} from '../../src/data/archiveRepository.ts';
import {DocumentVersionLabRepository} from '../../src/data/documentVersionRepository.ts';
import {initializeDocumentVersionLab} from '../../src/data/release.ts';
import {parseBackup,exportUnifiedBackup} from '../../src/data/backup.ts';
import {documentVersionBackupWire} from '../../src/data/documentVersionBackup.ts';
import {archiveEntries,archiveWireContent,archiveBackupWire,parseArchiveBackup} from '../../src/data/archiveBackup.ts';
import {parseSimulationBackup} from '../../src/data/simulationBackup.ts';
import {defaultCompany,newDocument} from '../../src/domain/documents.ts';
import {recordSnapshot} from '../../src/data/reviewedRecord.ts';
import {encryptArchiveBackup,encryptSimulationBackup,decryptSimulationBackup} from '../../src/data/encryptedBackup.ts';
import '../../src/style.css';

const name='factea-docu-lab-u3c-sc16-pwa-main';
const password='synthetic-sc-qualification-only';
const assistantHarness=import.meta.env.MODE==='sc-qualification'&&import.meta.env.VITE_FACTEA_SC_ASSISTANT_HARNESS==='1';
const assistantRepo=assistantHarness?new SimulationLabRepository(name):null;
const fullApp=assistantHarness&&import.meta.env.VITE_FACTEA_SC_FULL_APP_HARNESS==='1';
if(!scQualificationOrigin()||import.meta.env.DEV)throw Error('Artefact SC compilé et origine isolée requis');
async function seed(migrate=true){
 if((await indexedDB.databases()).some(d=>d.name===name))throw Error('Base de qualification déjà présente : aucun écrasement');
 const seedRepo=new DocumentVersionLabRepository(name+'-seed-'+crypto.randomUUID());
 const now=new Date(),year=now.getFullYear();
 const fixture=parseBackup({version:3,company:{...defaultCompany(year),name:'SC LAB FICTIF',address:'Qualification locale',onboardingCompleted:true},documents:[],clients:[],catalog:[],counters:[],exportedAt:now.toISOString()});
 await initializeDocumentVersionLab(fixture,seedRepo);
 const issued=await seedRepo.finalize({...newDocument('FACTURE',20),client:'CLIENT FICTIF',object:'SC PWA',lines:[{id:crypto.randomUUID(),designation:'Test synthétique',unit:'Pièce',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]},await seedRepo.company());
 const core=await exportUnifiedBackup(seedRepo);await initializeArchiveLab(documentVersionBackupWire(core.base,core.versions),name);
 const entry=archiveEntries(core).find(x=>x.entry.document.id===issued.id)!.entry;
 await archiveLabVersion(name,issued.id,1,recordSnapshot(entry),recordSnapshot(issued));
 if(!migrate)return;
 const source=await exportArchiveLab(name),review=await reviewSimulationMigration(name),encrypted=await encryptArchiveBackup(source,password);
 await migrateSimulationLab(name,review,encrypted,password);
}
const persistence={read:async()=>(await exportSimulationLab(name)).simulations,write:(expected:number,cmd:unknown)=>mutateSimulationLab(name,expected,cmd)};
async function snapshot(){const s=await exportSimulationLab(name);return {simulations:s.simulations,archive:archiveWireContent(s.archive),archives:s.archive.archives.length};}
async function backupProof(){
 const before=await exportSimulationLab(name),encrypted=await encryptSimulationBackup(before,password);
 const reject=async(fn:()=>Promise<unknown>)=>{try{await fn()}catch{return true}return false};
 const wrong=await reject(()=>decryptSimulationBackup(encrypted,'wrong')),altered=encrypted.slice();altered[altered.length-1]^=1;
 const tamper=await reject(()=>decryptSimulationBackup(altered,password)),decoded=await decryptSimulationBackup(encrypted,password);
 const target=name+'-restore-'+crypto.randomUUID(),restored=await initializeSimulationLab(target,decoded);
 const equal=recordSnapshot(restored.simulations)===recordSnapshot(before.simulations)&&archiveWireContent(restored.archive)===archiveWireContent(before.archive);
 const predecessorRefused=await reject(()=>exportArchiveLab(target)),after=await exportSimulationLab(name),unchanged=recordSnapshot(after.simulations)===recordSnapshot(before.simulations)&&archiveWireContent(after.archive)===archiveWireContent(before.archive);
 return {wrong,tamper,equal,predecessorRefused,unchanged,archives:restored.archive.archives.length,target,encryptedBytes:encrypted.length};
}
// Test harness API limited to the fixed synthetic fixture, never exposed by commercial builds.
async function scopeProof(){
 const other='factea-docu-lab-u3c-sc16-nonpwa-'+crypto.randomUUID();
 const before=await indexedDB.databases();
 let refused=false;
 try{await exportSimulationLab(other)}catch(e){refused=String(e).includes('SC qualification isolée requise')}
 const after=await indexedDB.databases();
 return {refused,dbCreated:before.some(d=>d.name===other)||after.some(d=>d.name===other)};
}
async function predecessorSnapshot(){if(!fullApp)throw Error('Full-app harness required');return archiveWireContent(await exportArchiveLab(name));}
async function verifyFullCopy(bytes:number[],secret:string){if(!fullApp)throw Error('Full-app harness required');const input=await decryptSimulationBackup(new Uint8Array(bytes),secret),live=await exportSimulationLab(name);return {payload:input.version,archiveEqual:archiveWireContent(input.archive)===archiveWireContent(live.archive),registryEqual:recordSnapshot(input.simulations)===recordSnapshot(live.simulations),archives:input.archive.archives.length,simulations:input.simulations.simulations.length};}
async function businessRestoreFixture(secret:string){if(!fullApp)throw Error('Full-app harness required');const live=await exportSimulationLab(name),parsed=await parseArchiveBackup(live.archive);const draft={...newDocument('DEVIS',20),id:'sc-restore-draft-001',client:'CLIENT RESTAURATION FICTIF',object:'Recette restauration V15'};const archive=await archiveBackupWire({...parsed.base,base:{...parsed.base.base,documents:[...parsed.base.base.documents,draft]}},parsed.archives);const input=await parseSimulationBackup({version:15,archive,simulations:live.simulations});return {bytes:Array.from(await encryptSimulationBackup(input,secret)),draftId:draft.id};}
Object.defineProperty(window,'__scPwaQualification',{value:Object.freeze({snapshot,backupProof,scopeProof,...(fullApp?{verifyFullCopy,businessRestoreFixture,predecessorSnapshot}:{})}),writable:false,configurable:false});
async function boot(){
const db=(await indexedDB.databases()).find(d=>d.name===name);
const root=createRoot(document.getElementById('root')!);
function Lab(){
 const [ready,setReady]=useState(db?.version===16),[busy,setBusy]=useState(false),[error,setError]=useState(''),[open,setOpen]=useState(true),[predecessor,setPredecessor]=useState(db?.version===15);
 if(fullApp&&predecessor&&!ready)return <SimulationMigrationGate onReady={()=>{setPredecessor(false);setReady(true)}}/>;
 return ready?(fullApp&&assistantRepo?<App labRepository={assistantRepo}/>:open?<main>{assistantRepo?<SmartAssistant repo={assistantRepo} onBack={()=>setOpen(false)} onOpenDocument={()=>{throw Error('Document navigation outside assistant harness')}} onDraft={()=>{throw Error('Transfer outside assistant harness')}}/>:<SmartCalculatorLab onBack={()=>setOpen(false)} persistence={persistence}/>}</main>:<main><button onClick={()=>setOpen(true)}>Rouvrir le calculateur</button></main>):<main className="app-shell"><h1>Bienvenue dans Smart Calculator</h1><p>Découvrez les simulations avec des exemples fictifs. Aucune donnée réelle n’est utilisée.</p><button disabled={busy||!!db} onClick={()=>{setBusy(true);void seed().then(()=>setReady(true),e=>setError(String(e))).finally(()=>setBusy(false));}}>Essayer avec des exemples</button>{fullApp&&<button disabled={busy||!!db} onClick={()=>{setBusy(true);void seed(false).then(()=>setPredecessor(true),e=>setError(String(e))).finally(()=>setBusy(false));}}>Essayer une migration fictive</button>}{db&&<p role="alert">Base incomplète : reprise refusée, aucun écrasement.</p>}{error&&<p role="alert">{error}</p>}</main>;
}
root.render(<Lab/>);
if(!navigator.serviceWorker)throw Error('Service worker indisponible');
void navigator.serviceWorker.register('/sw.js').catch(e=>console.error('SC precache refusé',String(e)));
}
void boot().catch(e=>{console.error('SC qualification refusée',String(e));});
