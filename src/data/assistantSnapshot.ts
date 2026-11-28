import {MODULE_SETTINGS_KEY,requireModuleEnabled} from './moduleSettings.ts';
import type {Repository} from './repository.ts';
import type {Client,CatalogItem,CommercialDocument,Company} from '../domain/types.ts';
import {LEDGER_KEY,storedLedger} from './expenseLedger.ts';
import type {Ledger} from './expenseLedger.ts';
import {localDate} from '../domain/documents.ts';
export type AssistantSnapshot={clients:Client[];catalog:CatalogItem[];documents:CommercialDocument[];company:Company;ledger:Ledger;today:string};
export function readAssistantSnapshot(repo:Repository):Promise<AssistantSnapshot>{
 return repo.transaction(['clients','catalog','documents','settings'],'readonly',(tx,set,fail)=>{
 const clients=tx.objectStore('clients').getAll(),catalog=tx.objectStore('catalog').getAll(),documents=tx.objectStore('documents').getAll(),company=tx.objectStore('settings').get('company'),ledger=tx.objectStore('settings').get(LEDGER_KEY),modules=tx.objectStore('settings').get(MODULE_SETTINGS_KEY);
 const requests=[clients,catalog,documents,company,ledger,modules];let n=0;
 for(const r of requests)r.onsuccess=()=>{if(++n!==requests.length)return;try{requireModuleEnabled(modules.result,'assistant');if(!company.result)throw Error('Configuration société absente.');set({clients:clients.result,catalog:catalog.result,documents:documents.result,company:company.result,ledger:storedLedger(ledger.result),today:localDate()})}catch(e){fail(e)}};
 });
}
