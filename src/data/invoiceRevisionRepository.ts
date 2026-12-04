import type {Repository} from './repository.ts';
import type {CommercialDocument} from '../domain/types.ts';
import type {RevisionRequest} from '../domain/invoiceRevision.ts';
import {appendInvoicePresentation,appendInvoiceRevision,readInvoiceRevisionRegistry,revisionRegistryHead} from '../domain/invoiceRevisionRegistry.ts';
import type {InvoiceRevisionRegistry,PresentationRequest} from '../domain/invoiceRevisionRegistry.ts';
import {recordSnapshot} from './reviewedRecord.ts';
export const INVOICE_REVISIONS_KEY='invoice-revisions-v1';
type Workspace={registry:InvoiceRevisionRegistry;documents:CommercialDocument[]};
function read(tx:IDBTransaction,done:(w:Workspace)=>void,fail:(e:unknown)=>void){
 const a=tx.objectStore('settings').get(INVOICE_REVISIONS_KEY),b=tx.objectStore('documents').getAll();let pending=2;
 const finish=()=>{if(--pending)return;try{const documents=b.result as CommercialDocument[];done({documents,registry:readInvoiceRevisionRegistry(a.result,documents)})}catch(e){fail(e)}};
 a.onsuccess=finish;b.onsuccess=finish;
}
export function readInvoiceRevisionWorkspace(repo:Repository){return repo.transaction<Workspace>(['settings','documents'],'readonly',(tx,set,fail)=>read(tx,set,fail))}
export function saveInvoiceRevision(repo:Repository,expected:Workspace,id:string,request:RevisionRequest,now=new Date()){
 const source=expected.documents.find(d=>d.id===id);if(!source)return Promise.reject(Error('Facture source absente'));
 const expectedSource=recordSnapshot(source),expectedHead=revisionRegistryHead(expected.registry),owned=structuredClone(request),time=new Date(now.getTime());
 return repo.costTransaction<Workspace>(['settings','documents'],(tx,set,fail)=>read(tx,current=>{
  const registry=appendInvoiceRevision(current.registry,current.documents,id,expectedHead,expectedSource,owned,time);
  tx.objectStore('settings').put(registry,INVOICE_REVISIONS_KEY);set({...current,registry});
 },fail));
}
export function guardInvoiceRevisionGraph(tx:IDBTransaction,done:()=>void,fail:(e:unknown)=>void){
 const a=tx.objectStore('settings').get(INVOICE_REVISIONS_KEY);
 a.onsuccess=()=>{try{if(a.result===undefined){done();return}read(tx,()=>done(),fail)}catch(e){fail(e)}};
}

export function saveInvoicePresentation(repo:Repository,expected:Workspace,id:string,request:PresentationRequest,now=new Date()){
 const source=expected.documents.find(d=>d.id===id);if(!source)return Promise.reject(Error('Facture source absente'));
 const expectedSource=recordSnapshot(source),expectedHead=revisionRegistryHead(expected.registry),owned=structuredClone(request),time=new Date(now.getTime());
 return repo.costTransaction<Workspace>(['settings','documents'],(tx,set,fail)=>read(tx,current=>{
  const registry=appendInvoicePresentation(current.registry,current.documents,id,expectedHead,expectedSource,owned,time);
  tx.objectStore('settings').put(registry,INVOICE_REVISIONS_KEY);set({...current,registry});
 },fail));
}
