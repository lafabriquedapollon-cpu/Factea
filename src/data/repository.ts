import {assertLegacyDocumentWrite,assertLegacyCompanyWrite,withProformaNumbering} from '../domain/proforma.ts';
import {recordSnapshot,assertReviewedRecord} from './reviewedRecord.ts';
import {CONTRACTS_KEY,guardContractGraph} from './contractRegistry.ts';
import {COSTS_KEY,guardCostGraph,guardCostDocumentPut} from './costRegistry.ts';
import {LEDGER_KEY} from './expenseLedger.ts';
import {PROJECTS_KEY,guardProjectReference} from './projectRegistry.ts';
import {BUSINESS_KEY,storedBusinessState,guardStockDeliveryGraph} from './businessState.ts';
import {MODULE_SETTINGS_KEY} from './moduleSettings.ts';
import {validateBusinessStock} from '../domain/businessProfile.ts';
import{conversionCandidates,conversionSnapshot}from '../domain/commercial.ts';
import{captureIssuer}from '../domain/issuer.ts';
import{rememberDocument,norm,clientConflict}from './memory.ts';
import{validRaster}from"../pdf/identity.ts";
import type {CommercialDocument,Company,Client,CatalogItem,Counter,PaymentMethod,DocumentType} from '../domain/types.ts';
import {defaultCompany,validateDocument,formatNumber,nextSequence,applyPayment,copyDocument} from '../domain/documents.ts';
export const DB_NAME='facture-pwa';export const DB_VERSION=11;export const STORE_KEYS={documents:'id',settings:null,counters:'key',clients:'id',catalog:'id'} as const;type Store=keyof typeof STORE_KEYS;
export type ConversionResult={kind:'created';document:CommercialDocument}|{kind:'existing';documents:CommercialDocument[];snapshot:string[]};
export class Repository {
 readonly name:string;
 constructor(name=DB_NAME){this.name=name}
 /** V11 fences older writers before PF activation. Preserve every existing store and record. */
 open():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{
 const req=indexedDB.open(this.name,DB_VERSION);let cancelled=false;
 req.onblocked=()=>{cancelled=true;reject(Error('Fermez les autres sessions FACTEA puis réessayez. Mise à niveau bloquée.'))};
 req.onupgradeneeded=e=>{const tx=req.transaction!;if(cancelled){tx.abort();return}try{
 const old=e.oldVersion,db=req.result;
 if(old>=3){if(db.objectStoreNames.length!==Object.keys(STORE_KEYS).length||Object.entries(STORE_KEYS).some(([n,key])=>!db.objectStoreNames.contains(n)||tx.objectStore(n).keyPath!==key))throw Error('Schéma FACTEA non reconnu : aucune migration effectuée.')}
 else for(const[n,key]of Object.entries(STORE_KEYS))if(!db.objectStoreNames.contains(n))db.createObjectStore(n,key?{keyPath:key}:undefined);
 if(old>=3){
  // Fail closed on partial/unknown schemas, never recreate or delete historical stores.
  const settings=tx.objectStore('settings'),docs=tx.objectStore('documents'),counters=tx.objectStore('counters');
  const a=settings.get('company'),b=docs.getAll(),c=counters.getAll();let pending=3;
  const checked=()=>{if(--pending!==0)return;try{
   const company=a.result as Company|undefined;
   if(company!==undefined){
    assertLegacyCompanyWrite(company);
    // Validate migration feasibility against both current and previously issued prefixes.
    withProformaNumbering(company, (b.result as CommercialDocument[]).filter(d=>d.status!=='DRAFT').map(d=>d.number.replace(/-\d{4}-\d+$/,'')));
   }
   for(const d of b.result as CommercialDocument[])assertLegacyDocumentWrite(d);
   for(const n of c.result as Counter[])if(!/^(DEVIS|FACTURE|BL|BC):\d{4}$/.test(n.key)||!Number.isSafeInteger(n.last)||n.last<0)throw Error('Compteur historique invalide');
  }catch(e){cancelled=true;tx.abort();reject(e)}};
  a.onsuccess=checked;b.onsuccess=checked;c.onsuccess=checked;
 }

 }catch(error){cancelled=true;tx.abort();reject(error)}};
 req.onsuccess=()=>{const db=req.result;if(cancelled){db.close();return}db.onversionchange=()=>db.close();resolve(db)};
 req.onerror=()=>{if(!cancelled)reject(req.error)};
 })}
 async transaction<T>(names:Store[],mode:IDBTransactionMode,fn:(tx:IDBTransaction,set:(value:T)=>void,fail:(e:unknown)=>void)=>void):Promise<T>{const db=await this.open();return new Promise<T>((resolve,reject)=>{const tx=db.transaction(names,mode);let value:T;let cause:unknown;const fail=(e:unknown)=>{cause=e;try{tx.abort()}catch{}};tx.oncomplete=()=>{db.close();resolve(value)};tx.onabort=()=>{db.close();reject(cause??tx.error??new Error('Transaction annulée'))};try{fn(tx,v=>value=v,fail)}catch(e){fail(e)}})}
 /** Domain writes touching the cost graph are validated before and after queued changes, inside one atomic transaction. */
 costTransaction<T>(names:Store[],fn:(tx:IDBTransaction,set:(value:T)=>void,fail:(e:unknown)=>void)=>void):Promise<T>{
  const scope:Store[]=[...new Set<Store>([...names,'settings','clients','documents','catalog'])];
  return this.transaction<T>(scope,'readwrite',(tx,set,fail)=>guardCostGraph(tx,()=>guardStockDeliveryGraph(tx,()=>guardContractGraph(tx,()=>{
   try{fn(tx,value=>guardCostGraph(tx,()=>guardStockDeliveryGraph(tx,()=>guardContractGraph(tx,()=>set(value),fail),fail),fail),fail)}catch(e){fail(e)}
  },fail),fail),fail));
 }
 get<T>(store:Store,key:IDBValidKey):Promise<T|undefined>{return this.transaction([store],'readonly',(tx,set)=>{const r=tx.objectStore(store).get(key);r.onsuccess=()=>set(r.result)})}
 all<T>(store:Store):Promise<T[]>{return this.transaction([store],'readonly',(tx,set)=>{const r=tx.objectStore(store).getAll();r.onsuccess=()=>set(r.result)})}
 put<T>(store:Store,value:T,key?:IDBValidKey):Promise<void>{if(store==='settings'&&key==='company')try{assertLegacyCompanyWrite(value as Company)}catch(e){return Promise.reject(e)}if(store==='documents')try{assertLegacyDocumentWrite(value as CommercialDocument)}catch(e){return Promise.reject(e)}if(store==='settings'&&(key===BUSINESS_KEY||key===MODULE_SETTINGS_KEY||key===PROJECTS_KEY||key===COSTS_KEY||key===LEDGER_KEY||key===CONTRACTS_KEY))return Promise.reject(Error('Utilisez les commandes métier.'));if(store==='catalog')return this.costTransaction(['catalog','settings'],(tx,set,fail)=>{const s=tx.objectStore('catalog'),a=s.getAll(),b=tx.objectStore('settings').get(BUSINESS_KEY);let pending=2;const done=()=>{if(--pending)return;try{const items=a.result as CatalogItem[],state=storedBusinessState(b.result,items),item=value as CatalogItem;validateBusinessStock(state.profile,state.stock,[...items.filter(x=>x.id!==item.id),item]);s.put(value,key);set(undefined)}catch(e){fail(e)}};a.onsuccess=done;b.onsuccess=done});if(store==='clients'||store==='documents')return this.costTransaction(['settings','clients','documents'],(tx,set,fail)=>{const write=()=>guardProjectReference(tx,store==='clients'?{store,put:value as Client}:{store,put:value as CommercialDocument},()=>{tx.objectStore(store).put(value,key);set(undefined)},fail);if(store==='documents')guardCostDocumentPut(tx,value as CommercialDocument,write,fail);else write()});return this.transaction([store],'readwrite',(tx,set)=>{tx.objectStore(store).put(value,key);set(undefined)})}
 async listDocuments(){return(await this.all<CommercialDocument>('documents')).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))}
 async company(){return(await this.get<Company>('settings','company'))??defaultCompany()}
 async saveCompany(c:Company,expected:Company|null=null){assertLegacyCompanyWrite(c);const reviewed=recordSnapshot(expected);if(!c.name.trim()||!c.address.trim()||!Number.isFinite(c.defaultVatRate)||c.defaultVatRate<0||c.defaultVatRate>100)throw new Error('Société invalide');if(![c.logoDataUrl,c.managerSignatureDataUrl,c.stampOriginalDataUrl,c.stampDataUrl].every(validRaster))throw Error('Image locale invalide');formatNumber('DEVIS',c.numberingBaseline.year,1,c.numberingPrefixes);if(Object.values(c.numberingBaseline.lastUsed).some(n=>!Number.isSafeInteger(n)||n<0||n>999999))throw new Error('Compteur invalide');await this.transaction<void>(['settings','counters'],'readwrite',(tx,set,fail)=>{const settings=tx.objectStore('settings'),prior=settings.get('company');prior.onsuccess=()=>{try{assertReviewedRecord(prior.result??(expected===null?null:defaultCompany()),reviewed,'Société');settings.put(c,'company');const store=tx.objectStore('counters');for(const [type,n] of Object.entries(c.numberingBaseline.lastUsed)){const key=type+':'+c.numberingBaseline.year,r=store.get(key);r.onsuccess=()=>store.put({key,last:Math.max(n,r.result?.last??0)})}set(undefined)}catch(e){fail(e)}}})}
 async saveDraft(d:CommercialDocument,expected:CommercialDocument|null=null){assertLegacyDocumentWrite(d);const reviewed=recordSnapshot(expected);if(d.status!=='DRAFT'||d.number||d.payments.length||d.issuerSnapshot!==undefined)throw new Error('Document non modifiable');await this.costTransaction<void>(['settings','clients','documents'],(tx,set,fail)=>{const s=tx.objectStore('documents'),r=s.get(d.id);r.onsuccess=()=>{try{assertReviewedRecord(r.result,reviewed,'Brouillon');if(r.result&&r.result.status!=='DRAFT')throw Error('Document déjà finalisé')}catch(e){fail(e);return}guardProjectReference(tx,{store:'documents',put:d},()=>{s.put(d);set(undefined)},fail)}})}
 /** Atomically consult the current graph and reserve one unnumbered draft.
  * An additional conversion requires the exact reviewed candidate snapshot.
  * No counter, client, catalogue or settings mutation occurs here. */
 async convert(sourceId:string,target:DocumentType,reviewed?:readonly string[]):Promise<ConversionResult>{
  return this.costTransaction<ConversionResult>(['documents'],(tx,set,fail)=>{
   const store=tx.objectStore('documents'),request=store.getAll();
   request.onsuccess=()=>{try{
    const all=request.result as CommercialDocument[],source=all.find(d=>d.id===sourceId);
    if(!source||!['FINALIZED','PAID'].includes(source.status)||target===source.type||!['DEVIS','FACTURE','BL','BC'].includes(target))throw Error('Conversion impossible : document d’origine indisponible ou invalide.');
    const candidates=conversionCandidates(all,sourceId,target),snapshot=conversionSnapshot(candidates);
    if(reviewed!==undefined?JSON.stringify(reviewed)!==JSON.stringify(snapshot):candidates.length>0){set({kind:'existing',documents:candidates,snapshot});return}
    const draft=copyDocument(source,target,true);store.add(draft);set({kind:'created',document:draft});
   }catch(e){fail(e)}};
  });
 }
 async deleteDraft(id:string,expected:CommercialDocument){const reviewed=recordSnapshot(expected);await this.costTransaction<void>(['settings','clients','documents'],(tx,set,fail)=>{const s=tx.objectStore('documents'),r=s.get(id);r.onsuccess=()=>{try{assertReviewedRecord(r.result,reviewed,'Brouillon');if(!r.result||r.result.status!=='DRAFT')throw Error('Document finalisé non supprimable')}catch(e){fail(e);return}guardProjectReference(tx,{store:'documents',remove:id},()=>{s.delete(id);set(undefined)},fail)}})}
 async finalize(d:CommercialDocument,company:Company,expected:CommercialDocument|null=null):Promise<CommercialDocument>{assertLegacyDocumentWrite(d);const reviewed=recordSnapshot(expected),reviewedCompany=recordSnapshot(company);if(d.status!=='DRAFT'||d.number||d.payments.length||d.issuerSnapshot!==undefined)throw new Error('Document déjà finalisé');const errors=validateDocument(d);if(errors.length)throw new Error(errors[0]);return this.costTransaction(['documents','counters','clients','catalog','settings'],(tx,set,fail)=>{const docs=tx.objectStore('documents'),counters=tx.objectStore('counters'),year=Number(d.date.slice(0,4)),key=d.type+':'+year;const a=docs.getAll(),b=counters.get(key),cl=tx.objectStore('clients').getAll(),ca=tx.objectStore('catalog').getAll(),pr=tx.objectStore('settings').get(BUSINESS_KEY),co=tx.objectStore('settings').get('company');let companyReady=false,currentCompany:Company;let businessReady=false,businessRaw:unknown;let existing:CommercialDocument[]|undefined,counter:Counter|undefined,loaded=false,clients:Client[]|undefined,catalog:CatalogItem[]|undefined,finished=false;const complete=()=>{if(!existing||!loaded||!clients||!catalog||!businessReady||!companyReady||finished)return;finished=true;try{assertReviewedRecord(existing.find(x=>x.id===d.id),reviewed,'Brouillon');assertReviewedRecord(currentCompany,reviewedCompany,'Société');if(existing.some(x=>x.id===d.id&&x.status!=='DRAFT'))throw new Error('Déjà finalisé');const n=nextSequence(d,existing,counter?.last??0,currentCompany),number=formatNumber(d.type,year,n,currentCompany.numberingPrefixes),now=new Date().toISOString();const final:CommercialDocument={...d,number,status:'FINALIZED',finalizedAt:now,updatedAt:now,issuerSnapshot:captureIssuer(currentCompany)};const state=storedBusinessState(businessRaw,catalog);const classified=new Set(state.profile.classifications.map(x=>x.articleId));const protectedNames=new Set(catalog.filter(x=>classified.has(x.id)).map(x=>norm(x.designation)));const memory=rememberDocument(final,clients,catalog,now,undefined,protectedNames);final.clientId=memory.client.id;guardProjectReference(tx,{store:'documents',put:final},()=>{counters.put({key,last:n});docs.put(final);tx.objectStore('clients').put(memory.client);for(const item of memory.items)tx.objectStore('catalog').put(item);set(final)},fail)}catch(e){fail(e)}};a.onsuccess=()=>{existing=a.result;complete()};b.onsuccess=()=>{counter=b.result;loaded=true;complete()};cl.onsuccess=()=>{clients=cl.result;complete()};ca.onsuccess=()=>{catalog=ca.result;complete()};pr.onsuccess=()=>{businessRaw=pr.result;businessReady=true;complete()};co.onsuccess=()=>{currentCompany=co.result??defaultCompany();companyReady=true;complete()}})}
 async payment(id:string,input:{amount:number;date:string;method:PaymentMethod;note?:string},expected:CommercialDocument):Promise<CommercialDocument>{const reviewed=recordSnapshot(expected);return this.costTransaction(['documents'],(tx,set,fail)=>{const s=tx.objectStore('documents'),r=s.getAll();r.onsuccess=()=>{try{const docs=r.result as CommercialDocument[],current=docs.find(d=>d.id===id);if(!current)throw Error('Facture introuvable');assertReviewedRecord(current,reviewed,'Facture');const d=applyPayment(current,input),ids=new Set<string>();for(const invoice of docs){if(invoice.type!=='FACTURE'||invoice.status==='DRAFT')continue;for(const p of (invoice.id===d.id?d:invoice).payments){if(!p.id||ids.has(p.id))throw Error('Identifiants de règlements incohérents : régularisation nécessaire.');ids.add(p.id)}}s.put(d);set(d)}catch(e){fail(e)}}})}
 async cancel(id:string,expected:CommercialDocument):Promise<CommercialDocument>{const reviewed=recordSnapshot(expected);return this.costTransaction(['documents'],(tx,set,fail)=>{const s=tx.objectStore('documents'),r=s.get(id);r.onsuccess=()=>{const d=r.result as CommercialDocument|undefined;try{assertReviewedRecord(d,reviewed,'Document')}catch(e){fail(e);return}if(!d||d.status==='DRAFT'||d.status==='CANCELLED'){fail(new Error('Annulation impossible'));return}if(d.type==='FACTURE'&&d.payments.length){fail(Error('Une facture avec règlement exige une régularisation préalable. Aucun paiement ne sera effacé.'));return}const now=new Date().toISOString(),next:CommercialDocument={...d,status:'CANCELLED',cancelledAt:now,updatedAt:now};s.put(next);set(next)}})}
 clients(){return this.all<Client>('clients')} catalog(){return this.all<CatalogItem>('catalog')}
 async saveClient(c:Client,expected:Client|null=null){const reviewed=recordSnapshot(expected);if(!c.name.trim()&&!c.company.trim())throw new Error('Nom ou société obligatoire');await this.costTransaction<void>(['clients'],(tx,set,fail)=>{const s=tx.objectStore('clients'),r=s.getAll();r.onsuccess=()=>{try{assertReviewedRecord((r.result as Client[]).find(x=>x.id===c.id),reviewed,'Client')}catch(e){fail(e);return}if((r.result as Client[]).some(x=>x.id!==c.id&&clientConflict(x,c))){fail(new Error('Une fiche client de même identité existe déjà. Vérifiez le nom et l’ICE.'));return}s.put({...c,updatedAt:new Date().toISOString()});set(undefined)}})}
 async saveItem(c:CatalogItem,expected:CatalogItem|null=null){const reviewed=recordSnapshot(expected);if(!c.designation.trim()||!c.unit.trim()||!Number.isFinite(c.lastUnitPriceHT)||c.lastUnitPriceHT<0||!Number.isFinite(c.vatRate)||c.vatRate<0||c.vatRate>100)throw new Error('Article invalide');await this.costTransaction<void>(['catalog','settings'],(tx,set,fail)=>{const s=tx.objectStore('catalog'),r=s.getAll(),p=tx.objectStore('settings').get(BUSINESS_KEY);let pending=2;const done=()=>{if(--pending)return;try{const items=r.result as CatalogItem[];assertReviewedRecord(items.find(x=>x.id===c.id),reviewed,'Article');if(items.some(x=>x.id!==c.id&&norm(x.designation)===norm(c.designation)))throw Error('Un article de cette désignation existe déjà. Modifiez la fiche existante.');const state=storedBusinessState(p.result,items);validateBusinessStock(state.profile,state.stock,[...items.filter(x=>x.id!==c.id),c]);s.put({...c,updatedAt:new Date().toISOString()});set(undefined)}catch(e){fail(e)}};r.onsuccess=done;p.onsuccess=done})}
 async removeMemory(store:'clients'|'catalog',id:string,expected:Client|CatalogItem){const reviewed=recordSnapshot(expected);
 if(store==='clients'){await this.costTransaction<void>(['settings','clients','documents'],(tx,set,fail)=>{const s=tx.objectStore(store),q=s.get(id);q.onsuccess=()=>{try{assertReviewedRecord(q.result,reviewed,'Client');if(!q.result)throw Error('Fiche absente')}catch(e){fail(e);return}guardProjectReference(tx,{store:'clients',remove:id},()=>{s.delete(id);set(undefined)},fail)}});return}
 await this.costTransaction<void>(['catalog','settings'],(tx,set,fail)=>{const s=tx.objectStore('catalog'),a=s.getAll(),b=tx.objectStore('settings').get(BUSINESS_KEY);let pending=2;const done=()=>{if(--pending)return;try{const items=a.result as CatalogItem[];assertReviewedRecord(items.find(x=>x.id===id),reviewed,'Article');if(!items.some(x=>x.id===id))throw Error('Fiche absente');const state=storedBusinessState(b.result,items);validateBusinessStock(state.profile,state.stock,items.filter(x=>x.id!==id));s.delete(id);set(undefined)}catch(e){fail(e)}};a.onsuccess=done;b.onsuccess=done})}

}

