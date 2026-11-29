import {PROJECTS_KEY,readProjectRegistry} from './projectRegistry.ts';
import {BUSINESS_KEY,storedBusinessState} from './businessState.ts';
import type {BusinessState} from './businessState.ts';
import {applyBusinessCommand} from '../domain/businessProfile.ts';
import type {BusinessCommand} from '../domain/businessProfile.ts';
import {STORED_MODULE_IDS,parseModuleSettings} from '../domain/modules.ts';
import {expenseSummary} from '../domain/expenses.ts';
import type {Repository} from './repository.ts';
import {applyModuleCommand,storedModuleSettings} from '../domain/modules.ts';
import type {ModuleCommand,ModuleSettings} from '../domain/modules.ts';
import {LEDGER_KEY,storedLedger} from './expenseLedger.ts';
export const MODULE_SETTINGS_KEY='r18-module-settings-v1';
export type ModuleReview={settings:ModuleSettings;ledgerRevision:number;remainingExpenseCents:number};
function reviewFrom(raw:unknown,ledgerRaw:unknown):ModuleReview{const ledger=storedLedger(ledgerRaw),finance=expenseSummary(ledger.expenses,'9999-12-31').finance;if(!finance)throw Error('Registre dépenses incohérent');return {settings:storedModuleSettings(raw),ledgerRevision:ledger.revision,remainingExpenseCents:finance.remainingCents}}
export function readModuleReview(repo:Repository):Promise<ModuleReview>{
 return repo.transaction(['settings'],'readonly',(tx,set,fail)=>{
  const s=tx.objectStore('settings'),a=s.get(MODULE_SETTINGS_KEY),b=s.get(LEDGER_KEY);let n=2;
  const finish=()=>{if(--n)return;try{set(reviewFrom(a.result,b.result))}catch(e){fail(e)}};
  a.onsuccess=finish;b.onsuccess=finish;
 });
}
/** Must run inside the settings transaction which also writes module-owned data. */
export function requireModuleEnabled(input:unknown,id:ModuleCommand['id']):void{
 if(!storedModuleSettings(input).enabled[id])throw Error('Module désactivé : réactivez-le avant cette opération.');
}
/** Confirm the exact reviewed expense ledger before switching expenses OFF. */
export function mutateModuleSettings(repo:Repository,expected:ModuleReview,command:ModuleCommand):Promise<ModuleSettings>{
 return repo.transaction(['settings'],'readwrite',(tx,set,fail)=>{
  const s=tx.objectStore('settings'),a=s.get(MODULE_SETTINGS_KEY),b=s.get(LEDGER_KEY);let n=2;
  const finish=()=>{if(--n)return;try{
   const current=storedModuleSettings(a.result),next=applyModuleCommand(current,expected.settings.revision,command);
   if(command.id==='expenses'&&!command.enabled&&storedLedger(b.result).revision!==expected.ledgerRevision)throw Error('Dépenses modifiées depuis la vérification : actualisez.');
   if(next.revision!==current.revision)s.put(next,MODULE_SETTINGS_KEY);set(next);
  }catch(e){fail(e)}};
  a.onsuccess=finish;b.onsuccess=finish;
 });
}

/** Read profile, catalog, module flags and ledger in one consistent snapshot. */
export function readModuleConfiguration(repo:Repository):Promise<{business:BusinessState;review:ModuleReview}>{
 return repo.transaction(['settings','catalog'],'readonly',(tx,set,fail)=>{
  const s=tx.objectStore('settings'),b=s.get(BUSINESS_KEY),m=s.get(MODULE_SETTINGS_KEY),l=s.get(LEDGER_KEY),c=tx.objectStore('catalog').getAll();let pending=4;
  const finish=()=>{if(--pending)return;try{set({business:storedBusinessState(b.result,c.result),review:reviewFrom(m.result,l.result)})}catch(e){fail(e)}};
  for(const r of [b,m,l,c])r.onsuccess=finish;
 });
}
/** Activity and explicitly selected modules commit together; no partial reset on failure. */
export function configureActivityModules(repo:Repository,expectedBusiness:BusinessState,expected:ModuleReview,command:Extract<BusinessCommand,{kind:'CONFIGURE'}>,choices:ModuleSettings['enabled'],projects?:{expectedRevision:number;enabled:boolean}):Promise<void>{
 return repo.transaction(['settings','catalog','clients','documents'],'readwrite',(tx,set,fail)=>{
  const s=tx.objectStore('settings'),b=s.get(BUSINESS_KEY),m=s.get(MODULE_SETTINGS_KEY),l=s.get(LEDGER_KEY),c=tx.objectStore('catalog').getAll(),pr=s.get(PROJECTS_KEY),cl=tx.objectStore('clients').getAll(),d=tx.objectStore('documents').getAll();let pending=7;
  const finish=()=>{if(--pending)return;try{
   const current=storedBusinessState(b.result,c.result),review=reviewFrom(m.result,l.result);
   if(current.stock.revision!==expectedBusiness.stock.revision)throw Error('Journal de stock modifié : actualisez.');
   if(review.settings.revision!==expected.settings.revision)throw Error('Modules modifiés : actualisez.');
   const selected=parseModuleSettings({version:1,revision:0,enabled:choices}).enabled;
   if(review.settings.enabled.expenses&&!selected.expenses&&review.ledgerRevision!==expected.ledgerRevision)throw Error('Dépenses modifiées depuis la vérification : actualisez.');
   const profile=applyBusinessCommand(current.profile,expectedBusiness.profile.revision,command,current.stock,c.result);
   let modules=review.settings;for(const id of STORED_MODULE_IDS)modules=applyModuleCommand(modules,modules.revision,{id,enabled:selected[id]});
   if(projects!==undefined){const p=readProjectRegistry(pr.result,{clients:cl.result,documents:d.result});if(p.revision!==projects.expectedRevision||typeof projects.enabled!=='boolean')throw Error('Dossiers modifiés : actualisez.');if(p.enabled!==projects.enabled){if(p.revision===Number.MAX_SAFE_INTEGER)throw Error('Révision dossiers invalide.');s.put({...p,enabled:projects.enabled,revision:p.revision+1},PROJECTS_KEY);}}
   s.put({...current,profile},BUSINESS_KEY);s.put(modules,MODULE_SETTINGS_KEY);set(undefined);
  }catch(e){fail(e)}};
  for(const r of [b,m,l,c,pr,cl,d])r.onsuccess=finish;
 });
}
