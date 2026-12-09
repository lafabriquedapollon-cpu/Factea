// Synthetic writer fixture for compiled rescue qualification only. No SW and no live origin.
import * as X from '../../src/data/archiveRepository.ts';
import {DocumentVersionLabRepository} from '../../src/data/documentVersionRepository.ts';
import {SimulationLabRepository} from '../../src/data/simulationLabRepository.ts';
import {initializeDocumentVersionLab} from '../../src/data/release.ts';
import {parseBackup,exportUnifiedBackup} from '../../src/data/backup.ts';
import {documentVersionBackupWire} from '../../src/data/documentVersionBackup.ts';
import {archiveEntries,archiveWireContent,sha256} from '../../src/data/archiveBackup.ts';
import {defaultCompany,newDocument} from '../../src/domain/documents.ts';
import {recordSnapshot} from '../../src/data/reviewedRecord.ts';
import {encryptArchiveBackup,decryptArchiveImport,decryptSimulationBackup,encryptSimulationBackup} from '../../src/data/encryptedBackup.ts';
import {templateValues} from '../../src/domain/smartCalculator/demoExamples.ts';
import {mutateCosts,readCostWorkspace} from '../../src/data/costRegistry.ts';
import {mutateProjects,readProjectWorkspace} from '../../src/data/projectRegistry.ts';
const prefix='factea-docu-lab-u3c-sc16-pwa-rescue-';
const name=prefix+'source',secret='synthetic-qualification-rescue';
const check=()=>{if(import.meta.env.DEV||!X.scQualificationOrigin())throw Error('Writer fixture isolated');};
export async function fingerprint(target=name){
 check();if(!target.startsWith(prefix))throw Error('Fixture target refused');
 const w=await X.exportSimulationLab(target);return sha256(new TextEncoder().encode(recordSnapshot({archive:archiveWireContent(w.archive),simulations:w.simulations})));
}
export async function seed(){
 check();const repo=new DocumentVersionLabRepository(prefix+'seed'),now=new Date(),year=now.getFullYear(),today=now.toISOString().slice(0,10);
 const b=parseBackup({version:3,company:{...defaultCompany(year),name:'SC RESCUE FICTIF',address:'Qualification',onboardingCompleted:true},documents:[],clients:[],catalog:[],counters:[],exportedAt:now.toISOString()});
 await initializeDocumentVersionLab(b,repo);
 const issued=await repo.finalize({...newDocument('FACTURE',20),client:'CLIENT FICTIF',object:'Secours SC',lines:[{id:crypto.randomUUID(),designation:'Synthétique',unit:'Pièce',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]},await repo.company());
 const core=await exportUnifiedBackup(repo);await X.initializeArchiveLab(documentVersionBackupWire(core.base,core.versions),name);
 const entry=archiveEntries(core).find(x=>x.entry.document.id===issued.id)!.entry;
 await X.archiveLabVersion(name,issued.id,1,recordSnapshot(entry),recordSnapshot(issued));
 const archive=await X.exportArchiveLab(name),review=await X.reviewSimulationMigration(name),v14=await encryptArchiveBackup(archive,secret);
 await X.migrateSimulationLab(name,review,v14,secret);
 const writer=new SimulationLabRepository(name);
 await mutateCosts(writer,await readCostWorkspace(writer),{kind:'ENABLE',enabled:true});
 const p=await readProjectWorkspace(writer),client=p.clients[0];await mutateProjects(writer,p.registry.revision,{kind:'ENABLE',enabled:true});
 const draft={title:'Secours fictif',kind:'IMPORT_DISTRIBUTION',values:templateValues('IMPORT_DISTRIBUTION'),price:'250',favorable:'275',adverse:'225',sourceText:''};
 let r=await X.mutateSimulationLab(name,0,{kind:'CREATE',id:'sim',draft});
 r=await X.mutateSimulationLab(name,r.revision,{kind:'VALIDATE',id:'sim',expectedRevision:1,reviewedAt:now.toISOString(),acknowledged:true});
 const cq={operationId:'cat',sourceLine:'LOT',designation:'Article secours fictif',vatPercent:'20'},cr=await X.reviewSimulationCatalog(name,'sim',1,cq);await X.createSimulationCatalog(name,'sim',1,cq,cr,true);
 const kq={operationId:'cost',articleId:cr.item.id,effectiveDate:today};await X.createSimulationCost(name,'sim',1,kq,await X.reviewSimulationCost(name,'sim',1,kq),true);
 const clientName=client.company.trim()||client.name.trim(),qq={operationId:'quote',clientId:client.id,clientName,object:'Devis fictif',lines:[{sourceLine:'LOT',designation:'Lot',vatPercent:'20'}]};await X.createSimulationQuote(name,'sim',1,qq,await X.reviewSimulationQuote(name,'sim',1,qq),true);
 const pq={operationId:'project',clientId:client.id,clientName,title:'Dossier secours fictif',description:'Pas de comptabilisation'};await X.createSimulationProject(name,'sim',1,pq,await X.reviewSimulationProject(name,'sim',1,pq),true);
 const full=await X.exportSimulationLab(name);
 await X.mutateSimulationLab(name,full.simulations.revision,{kind:'AUTOSAVE',id:'sim',expectedRevision:1,draft:{...draft,price:'251'}});
 // DB15 predecessor kept distinct, for refusal without upgrading or changing schema.
 await X.initializeArchiveLab(archive,prefix+'old');
 return {name,old:prefix+'old',secret,fingerprint:await fingerprint(),v14:Array.from(v14),bytes:Array.from(await encryptSimulationBackup(await X.exportSimulationLab(name),secret))};
}
export async function restore(bytes:number[]){
 check();const input=Uint8Array.from(bytes),w=await decryptSimulationBackup(input,secret);
 await X.initializeSimulationLab(prefix+'restored',w);
 let oldReaderRefused=false;try{await decryptArchiveImport(input,secret)}catch{oldReaderRefused=true;}
 return {fingerprint:await fingerprint(prefix+'restored'),source:await fingerprint(),oldReaderRefused};
}
