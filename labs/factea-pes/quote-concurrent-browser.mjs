import {archiveWireContent,parseArchiveBackup} from '../../src/data/archiveBackup.ts';
import {createSimulationQuote,exportSimulationLab,initializeSimulationLab,mutateSimulationLab,reviewSimulationQuote} from '../../src/data/archiveRepository.ts';
import {recordSnapshot} from '../../src/data/reviewedRecord.ts';
import {templateValues} from '../../src/domain/smartCalculator/demoExamples.ts';

const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const same=(a,b)=>recordSnapshot(a)===recordSnapshot(b);
const id='pesConcurrentQuote';
const read=async name=>{const w=await exportSimulationLab(name);return {archive:JSON.parse(archiveWireContent(w.archive)),simulations:w.simulations}};
export async function prepare(core){
 const name='factea-docu-lab-u3c-sc16-pes-race-'+crypto.randomUUID();
 const w=await initializeSimulationLab(name,core),client=(await parseArchiveBackup(w.archive)).base.base.clients[0];
 check(client,'Client fictif absent');
 const registry=await mutateSimulationLab(name,w.simulations.revision,{kind:'CREATE',id,draft:{title:'Lot fictif simultané',kind:'IMPORT_DISTRIBUTION',values:templateValues('IMPORT_DISTRIBUTION'),price:'250',favorable:'275',adverse:'225',sourceText:''}});
 await mutateSimulationLab(name,registry.revision,{kind:'VALIDATE',id,expectedRevision:1,acknowledged:true,reviewedAt:new Date().toISOString()});
 const request={operationId:'pesConcurrentOp',clientId:client.id,clientName:client.company.trim()||client.name.trim(),object:'Devis fictif simultané',lines:[{sourceLine:'LOT',designation:'Lot fictif',vatPercent:'20'}]};
 return {name,request,review:await reviewSimulationQuote(name,id,1,request),before:await read(name)};
}
export function arm({name,request,review}){
 const button=document.querySelector('button'),status=document.querySelector('output');
 sessionStorage.setItem('pes-race-name',name);
 button.onclick=async()=>{
  button.disabled=true;
  let outcome;
  try{
   await window.pesConfirmBarrier();
   outcome=(await createSimulationQuote(name,id,1,request,review,true)).kind;
   status.textContent=outcome==='CREATED'?'Devis créé':'Déjà confirmé : aucun second devis';
  }catch(error){
   const msg=error.message;
   if(!['Revue devis obsolète','Données locales modifiées depuis la revue'].includes(msg)){status.setAttribute('role','alert');status.textContent=String(error);status.dataset.result='UNEXPECTED';return;}
   outcome='CONFLICT';status.textContent=msg+' : rouvrez le devis, aucune seconde écriture';
  }
  status.dataset.result=outcome;
 };
 button.disabled=false;
}
export async function verify({name,request,before}){
 const after=await read(name),quote=after.archive.base.documents.find(x=>!before.archive.base.documents.some(y=>y.id===x.id));
 check(quote?.status==='DRAFT'&&quote.number===''&&quote.lines.length===1&&quote.lines[0].quantity===8&&quote.lines[0].unitPriceHT===250&&quote.lines[0].vatRate===20,'Devis différent de l’oracle');
 const expected=structuredClone(after.archive);expected.base.documents=expected.base.documents.filter(x=>x.id!==quote.id);
 check(same(expected,before.archive),'Modification en dehors du nouveau devis');
 const {quoteReceipts:_,revision,...state}=after.simulations,old=before.simulations.quoteReceipts??[],receipts=after.simulations.quoteReceipts??[];
 const {quoteReceipts:__,revision:oldRevision,...oldState}=before.simulations;
 const matching=receipts.filter(x=>x.operationId===request.operationId);
 check(matching.length===1&&matching[0].documentId===quote.id&&matching[0].simulationId===id&&matching[0].simulationRevision===1,'Reçu manquant, dupliqué ou non lié');
 check(receipts.length===old.length+1&&same(receipts.filter(x=>x.operationId!==request.operationId),old)&&revision===oldRevision+1&&same(state,oldState),'Registre de simulations modifié hors reçu');
 return after;
}
export async function reopen(expected){
 const name=sessionStorage.getItem('pes-race-name');
 check(name?.startsWith('factea-docu-lab-u3c-sc16-pes-race-'),'Session LAB manquante');
 check(same(await read(name),expected),'État différent après rechargement');
 document.querySelector('output').textContent='Réouverture vérifiée : un devis, un reçu, aucun doublon';
}
