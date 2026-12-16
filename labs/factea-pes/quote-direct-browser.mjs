import {archiveWireContent,parseArchiveBackup} from '../../src/data/archiveBackup.ts';
import {createSimulationQuote,exportSimulationLab,initializeSimulationLab,mutateSimulationLab,reviewSimulationQuote} from '../../src/data/archiveRepository.ts';
import {recordSnapshot} from '../../src/data/reviewedRecord.ts';
import {templateValues} from '../../src/domain/smartCalculator/demoExamples.ts';

const id='pesDirectQuote',form=document.querySelector('form'),out=document.querySelector('output'),confirm=document.querySelector('#confirm');
const name='factea-docu-lab-u3c-sc16-pes-direct-'+crypto.randomUUID();
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const snapshot=async()=>{const w=await exportSimulationLab(name);return {archive:JSON.parse(archiveWireContent(w.archive)),simulations:w.simulations}};
const same=(a,b)=>recordSnapshot(a)===recordSnapshot(b);
const error=e=>{out.setAttribute('role','alert');out.textContent=String(e)};
const cents=x=>Math.round(Number(x)*100);
const summary=d=>{
 check(d.lines.length===1,'Nombre de lignes incorrect');
 const [{quantity,unitPriceHT,vatRate,discountPercent}]=d.lines;
 const ht=cents(quantity*unitPriceHT),vat=Math.round(ht*vatRate/100);
 check(discountPercent===0,'Remise inattendue');
 return {quantity,unitPriceHT,vatRate,ht,vat,ttc:ht+vat};
};
export async function boot(core){
 const w=await initializeSimulationLab(name,core),parsed=await parseArchiveBackup(w.archive);
 const client=parsed.base.base.clients[0];check(client,'Client fictif absent');
 const label=client.company.trim()||client.name.trim();document.querySelector('select').append(new Option(label,client.id));
 const w1=await mutateSimulationLab(name,w.simulations.revision,{kind:'CREATE',id,draft:{title:'Lot fictif',kind:'IMPORT_DISTRIBUTION',values:templateValues('IMPORT_DISTRIBUTION'),price:'250',favorable:'275',adverse:'225',sourceText:''}});
 const reviewed=await mutateSimulationLab(name,w1.revision,{kind:'VALIDATE',id,expectedRevision:1,acknowledged:true,reviewedAt:new Date().toISOString()});
 check(reviewed.simulations.some(s=>s.id===id&&s.versions.length===1),'Simulation durable absente');
 const before=await snapshot();
 form.oninput=()=>{confirm.disabled=true;out.textContent='';delete out.dataset.proof;};
 form.onsubmit=async e=>{
  e.preventDefault();out.removeAttribute('role');
  try{
   const fields=new FormData(form);
   check(fields.get('client')===client.id,'Client différent');
   const request={operationId:'pesDirectOp',clientId:client.id,clientName:label,object:fields.get('object'),lines:[{sourceLine:'LOT',designation:fields.get('designation'),vatPercent:fields.get('vat')}]};
   const review=await reviewSimulationQuote(name,id,1,request);
   check(same(before,await snapshot()),'Écriture avant confirmation');
   const preview=summary(review.document);
   out.textContent='Quantité reprise : '+preview.quantity+' · Prix HT repris : '+preview.unitPriceHT+' DH · TTC : '+preview.ttc/100+' DH';
   confirm.onclick=async()=>{
    confirm.disabled=true;
    try{
     const created=await createSimulationQuote(name,id,1,request,review,true);
     check(created.kind==='CREATED','Devis non créé');
     const after=await snapshot(),expected=structuredClone(before);
     const d=after.archive.base.documents.find(x=>x.id===created.receipt.documentId);
     check(d?.status==='DRAFT'&&!d.number&&d.clientId===client.id&&d.object===request.object&&d.lines[0].designation===request.lines[0].designation,'Brouillon différent de la revue');
     const totals=summary(d);check(same(preview,totals),'Montants modifiés après confirmation');
     expected.archive.base.documents=after.archive.base.documents.filter(x=>x.id!==d.id);
     check(same(expected.archive,before.archive),'Écriture hors nouveau devis');
     expected.archive=after.archive;expected.simulations.revision++;
     expected.simulations.quoteReceipts=[...(before.simulations.quoteReceipts??[]),created.receipt];
     check(same(expected,after)&&created.receipt.simulationId===id&&created.receipt.simulationRevision===1,'Reçu ou registre inattendu');
     sessionStorage.setItem('pes-direct-name',name);
     sessionStorage.setItem('pes-direct-sha',await digest(after));
     out.textContent='Brouillon sans numéro et reçu enregistrés';
     out.dataset.proof=JSON.stringify({...totals,oneDraft:true,oneReceipt:true,withoutNumber:true,noWriteBeforeConfirm:true,otherRecordsUnchanged:true});
    }catch(e){error(e);}
   };
   confirm.disabled=false;
  }catch(e){error(e);}
 };
 form.querySelector('fieldset').disabled=false;
 return client.id;
}
const digest=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(recordSnapshot(x)))),v=>v.toString(16).padStart(2,'0')).join('');
export async function reopen(){
 const saved=sessionStorage.getItem('pes-direct-name');
 check(saved?.startsWith('factea-docu-lab-u3c-sc16-pes-direct-'),'Session LAB manquante');
 const w=await exportSimulationLab(saved);
 const sha=await digest({archive:JSON.parse(archiveWireContent(w.archive)),simulations:w.simulations});
 check(sha===sessionStorage.getItem('pes-direct-sha'),'Relecture différente');
 out.textContent='Réouverture vérifiée : brouillon sans numéro et reçu';
 return true;
}
