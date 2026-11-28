import {expenseSummary} from '../domain/expenses.ts';
import type {Repository} from './repository.ts';
import {applyModuleCommand,storedModuleSettings} from '../domain/modules.ts';
import type {ModuleCommand,ModuleSettings} from '../domain/modules.ts';
import {LEDGER_KEY,storedLedger} from './expenseLedger.ts';
export const MODULE_SETTINGS_KEY='r18-module-settings-v1';
export type ModuleReview={settings:ModuleSettings;ledgerRevision:number;remainingExpenseCents:number};
export function readModuleReview(repo:Repository):Promise<ModuleReview>{
 return repo.transaction(['settings'],'readonly',(tx,set,fail)=>{
  const s=tx.objectStore('settings'),a=s.get(MODULE_SETTINGS_KEY),b=s.get(LEDGER_KEY);let n=2;
  const finish=()=>{if(--n)return;try{const ledger=storedLedger(b.result),finance=expenseSummary(ledger.expenses,'9999-12-31').finance;if(!finance)throw Error('Registre dépenses incohérent');set({settings:storedModuleSettings(a.result),ledgerRevision:ledger.revision,remainingExpenseCents:finance.remainingCents})}catch(e){fail(e)}};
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
