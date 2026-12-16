import {archiveWireContent,parseArchiveBackup} from '../../src/data/archiveBackup.ts';
import {createSimulationQuote,exportSimulationLab,initializeSimulationLab,mutateSimulationLab,reviewSimulationQuote} from '../../src/data/archiveRepository.ts';
import {recordSnapshot} from '../../src/data/reviewedRecord.ts';
import {templateValues} from '../../src/domain/smartCalculator/demoExamples.ts';

const same=(a,b)=>recordSnapshot(a)===recordSnapshot(b);
const check=(pass,message)=>{if(!pass)throw Error(message);};
const fresh='factea-docu-lab-u3c-sc16-pes-'+crypto.randomUUID();
let ready=false,result=null;
export async function prepare(core){
 await initializeSimulationLab(fresh,core);
 const before=await exportSimulationLab(fresh),registry=before.simulations;
 const base=(await parseArchiveBackup(before.archive)).base.base;
 const client=base.clients[0];check(client,'Fixture client absent');
 const draft={title:'Lot fictif PES',kind:'IMPORT_DISTRIBUTION',values:templateValues('IMPORT_DISTRIBUTION'),price:'250',favorable:'275',adverse:'225',sourceText:''};
 const id='pesAtomicQuote';
 let snapshot=await mutateSimulationLab(fresh,registry.revision,{kind:'CREATE',id,draft});
 snapshot=await mutateSimulationLab(fresh,snapshot.revision,{kind:'VALIDATE',id,expectedRevision:1,acknowledged:true,reviewedAt:new Date().toISOString()});
 const request={operationId:'pesAtomicQuoteOp',clientId:client.id,clientName:client.company.trim()||client.name.trim(),object:'Devis fictif PES',lines:[{sourceLine:'LOT',designation:'Lot fictif PES',vatPercent:'20'}]};
 const review=await reviewSimulationQuote(fresh,id,1,request),prior=await exportSimulationLab(fresh),priorBase=(await parseArchiveBackup(prior.archive)).base.base;
 const originalReceipts=prior.simulations.quoteReceipts??[];
 check(!originalReceipts.some(x=>x.operationId===request.operationId),'Operation déjà présente');
 const content=w=>[archiveWireContent(w.archive),w.simulations];
 const button=document.querySelector('button'),status=document.querySelector('output');
 let phase=0;
 button.onclick=async()=>{
  button.disabled=true;
  try{
   if(phase===0){
    let failure;
    try{await createSimulationQuote(fresh,id,1,request,review,true,50*1024*1024,true);}catch(error){failure=String(error);}
    check(failure?.includes('Annulation transfert devis SC'),'Interruption non prouvée : '+failure);
    check(same(content(await exportSimulationLab(fresh)),content(prior)),'Etat différent après annulation');
    status.textContent='Transaction interrompue : aucun devis ni reçu ajouté';button.textContent='Reprendre la même opération';phase=1;
   }else{
    const created=await createSimulationQuote(fresh,id,1,request,review,true);
    check(created.kind==='CREATED','Reprise sans création');
    const after=await exportSimulationLab(fresh),parsed=await parseArchiveBackup(after.archive),documents=parsed.base.base.documents;
    const quote=documents.find(x=>x.id===created.receipt.documentId);
    check(quote&&quote.status==='DRAFT'&&quote.number===''&&quote.lines.length===1&&quote.lines[0].quantity===8&&quote.lines[0].unitPriceHT===250&&quote.lines[0].vatRate===20,'Devis différent');
    check(documents.length===priorBase.documents.length+1,'Nombre de devis incorrect');
    // The reader regenerates the export timestamp on every read, not a database write.
    const {documents:_,exportedAt:beforeExportedAt,...priorOther}=priorBase;
    const {documents:__,exportedAt:afterExportedAt,...afterOther}=parsed.base.base;
    check([beforeExportedAt,afterExportedAt].every(x=>typeof x==='string'&&Number.isFinite(Date.parse(x))),'Métadonnée export invalide');
    const changed=Object.keys({...priorOther,...afterOther}).filter(key=>!same(priorOther[key],afterOther[key]));
    check(same(priorOther,afterOther),'Autres registres modifiés : '+changed.join(', '));
    check(same(documents.filter(x=>x.id!==quote.id),priorBase.documents),'Documents préexistants modifiés');
    const beforeArchives=(await parseArchiveBackup(prior.archive)).archives,archives=async w=>Promise.all(w.map(async ({bytes,...rest})=>({...rest,content:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)))})));
    check(same(await archives(beforeArchives),await archives(parsed.archives)),'Archives modifiées');
    const receipts=after.simulations.quoteReceipts??[];
    check(receipts.length===originalReceipts.length+1&&same(receipts.filter(x=>x.operationId!==request.operationId),originalReceipts)&&same(receipts.find(x=>x.operationId===request.operationId),created.receipt),'Reçu manquant ou dupliqué');
    const repeated=await createSimulationQuote(fresh,id,1,request,review,true);
    check(repeated.kind==='ALREADY_APPLIED'&&same(repeated.receipt,created.receipt),'Rejeu non idempotent');
    check(same(content(await exportSimulationLab(fresh)),content(after)),'Etat modifié après rejeu');
    sessionStorage.setItem('pes-atomic-reload',JSON.stringify({name:fresh,expected:await digest(content(after))}));
    result={environment:'DB16 isolée',injectedAbort:true,rollbackExact:true,draftCount:1,receiptCount:1,withoutNumber:true,countersUnchanged:true,archivesUnchanged:true,otherRecordsUnchanged:true,replayIdempotent:true,reloadExact:false};
    status.textContent='Reprise et rejeu contrôlés : un devis, un reçu';return;
   }
   button.disabled=false;
  }catch(error){status.setAttribute('role','alert');status.textContent=String(error);}
 };
 button.disabled=false;ready=true;
}
async function digest(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(recordSnapshot(value)))),x=>x.toString(16).padStart(2,'0')).join('');}
export function proof(){check(ready&&result,'Preuve incomplète');return result;}
export async function afterReload(){
 const x=JSON.parse(sessionStorage.getItem('pes-atomic-reload'));
 check(x&&x.name.startsWith('factea-docu-lab-u3c-sc16-pes-'),'Destination LAB absente');
 const w=await exportSimulationLab(x.name);
 check(await digest([archiveWireContent(w.archive),w.simulations])===x.expected,'Persistance différente après rechargement');
 sessionStorage.removeItem('pes-atomic-reload');
 document.querySelector('output').textContent='Rechargement vérifié : un devis, un reçu, aucun doublon';
 return true;
}

