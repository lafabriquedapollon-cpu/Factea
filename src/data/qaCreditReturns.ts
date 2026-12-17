import {proposeQaCreditReturn,QA_CREDITS_KEY} from '../domain/qaCreditReturn.ts';
import type {QaCreditReturn} from '../domain/qaCreditReturn.ts';
import type {CommercialDocument,CatalogItem} from '../domain/types.ts';
import {localDate} from '../domain/documents.ts';
import {BUSINESS_KEY,parseBusinessState,storedBusinessState,validateStockDeliveryRefs} from './businessState.ts';
import {OS_REHEARSAL_ORIGIN,osCommercialReleaseTarget} from './osQualificationScope.ts';
import type {Repository} from './repository.ts';

export const qaCreditEnabled=(name:string)=>import.meta.env?.VITE_FACTEA_PES_CREDIT==='1'&&globalThis.location?.origin===OS_REHEARSAL_ORIGIN&&osCommercialReleaseTarget(name);
const scope=(repo:Repository,id:string)=>{if(!qaCreditEnabled(repo.name)||!id.startsWith('pes-r69-'))throw Error('Recette fictive isolée uniquement.');};
const canon=(x:unknown)=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
export async function getQaCredit(repo:Repository,id:string){
 scope(repo,id);
 const rows=await repo.get<QaCreditReturn[]>('settings',QA_CREDITS_KEY);
 return rows?.find(x=>x.invoiceId===id)??null;
}
export async function issueQaCredit(repo:Repository,reviewed:CommercialDocument,quantity:string){
 scope(repo,reviewed.id);
 return repo.costTransaction<QaCreditReturn>(['settings','documents','catalog'],(tx,set,fail)=>{
  const s=tx.objectStore('settings'),raw=s.get(BUSINESS_KEY),credits=s.get(QA_CREDITS_KEY),docs=tx.objectStore('documents').getAll(),items=tx.objectStore('catalog').getAll();
  let waiting=4;const finish=()=>{if(--waiting)return;
   try{
    const catalog=items.result as CatalogItem[],documents=docs.result as CommercialDocument[],invoice=documents.find(x=>x.id===reviewed.id);
    if(!invoice||canon(invoice)!==canon(reviewed))throw Error('Facture modifiée : rouvrir la fiche.');
    const state=storedBusinessState(raw.result,catalog),value=state.valuation;if(!value)throw Error('Valorisation obligatoire.');
    const existing=(credits.result??[]) as QaCreditReturn[];
    if(!Array.isArray(existing)||existing.some(x=>x?.kind!=='QA_NON_FISCAL_CREDIT'||!state.stock.movements.some(m=>m.id===x.returnId)))throw Error('Registre QA incohérent.');
    const next=proposeQaCreditReturn({invoice,documents,catalog,profile:state.profile,stock:state.stock,register:value.register,existing},quantity,localDate());
    const saved=parseBusinessState({...state,stock:next.stock,valuation:{...value,register:next.register}},catalog);
    validateStockDeliveryRefs(saved,documents);
    s.put(saved,BUSINESS_KEY);s.put([...existing,next.credit],QA_CREDITS_KEY);set(next.credit);
   }catch(e){fail(e)}
  };
  raw.onsuccess=finish;credits.onsuccess=finish;docs.onsuccess=finish;items.onsuccess=finish;
 });
}
