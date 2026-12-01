import type {Repository} from './repository.ts';
import {LEDGER_KEY,storedLedger} from './expenseLedger.ts';
import type {CommercialDocument,Company} from '../domain/types.ts';
import {validateIssuerSnapshot} from '../domain/issuer.ts';
import {accountingPack} from '../domain/accountingPack.ts';
import type {AccountingPack} from '../domain/accountingPack.ts';

type Identity={name:string;ice:string;ifNumber:string};
type HistoricalIdentity={documentId:string;source:'ISSUED_SNAPSHOT';identity:Identity}|{documentId:string;source:'UNKNOWN_LEGACY';identity:null};
export type AccountingSnapshot={pack:AccountingPack;currentCompany:Identity|null;ledgerPresent:boolean;historicalIssuers:HistoricalIdentity[]};
const project=(v:Pick<Company,'name'|'ice'|'ifNumber'>):Identity=>{
 if(![v.name,v.ice,v.ifNumber].every(x=>typeof x==='string'))throw Error('Identité société incohérente');
 return{name:v.name,ice:v.ice,ifNumber:v.ifNumber};
};
/** All required financial records are read in one IndexedDB readonly transaction.
 * No write, module enablement, backup export, network or document regeneration.
 * Only selected financial rows and minimal issuer identity leave this function. */
export function readAccountingSnapshot(repo:Repository,today:string,from:string,to:string):Promise<AccountingSnapshot>{
 return repo.transaction<AccountingSnapshot>(['documents','settings'],'readonly',(tx,set,fail)=>{
  const docs=tx.objectStore('documents').getAll(),settings=tx.objectStore('settings'),ledger=settings.get(LEDGER_KEY),company=settings.get('company');
  let pending=3;
  const done=()=>{if(--pending)return;try{
   const records=docs.result as CommercialDocument[],l=storedLedger(ledger.result),result=accountingPack(records,l.expenses,today,from,to);
   if(!result.ok)throw Error(result.reason);
   const p=result.pack,required=new Set([...p.sales.map(x=>x.id),...p.receipts.map(x=>x.documentId)]);
   const historicalIssuers:HistoricalIdentity[]=records.filter(d=>required.has(d.id)).map(d=>d.issuerSnapshot
     ?{documentId:d.id,source:'ISSUED_SNAPSHOT',identity:project(validateIssuerSnapshot(d.issuerSnapshot).identity)}
     :{documentId:d.id,source:'UNKNOWN_LEGACY',identity:null});
   historicalIssuers.sort((a,b)=>a.documentId<b.documentId?-1:a.documentId>b.documentId?1:0);
   set({pack:p,currentCompany:company.result===undefined?null:project(company.result as Company),ledgerPresent:ledger.result!==undefined,historicalIssuers});
  }catch(e){fail(e)}};
  docs.onsuccess=done;ledger.onsuccess=done;company.onsuccess=done;
 });
}
