import {localDate,validDate} from '../domain/documents.ts';
import {expenseSummary,validExpense} from '../domain/expenses.ts';
import type {Expense,ExpensePayment} from '../domain/expenses.ts';
import type {Repository} from './repository.ts';
import {MODULE_SETTINGS_KEY,requireModuleEnabled} from './moduleSettings.ts';
export const LEDGER_KEY='r14-expense-ledger-v1';
export type Supplier={id:string;name:string;ice:string;phone:string;email:string};
export type Ledger={version:1;revision:number;suppliers:Supplier[];expenses:Expense[]};
export type LedgerCommand={kind:'supplier';supplier:Supplier}|{kind:'expense';expense:Expense}|{kind:'pay';id:string;payment:ExpensePayment}|{kind:'void';id:string};
export const emptyLedger=():Ledger=>({version:1,revision:0,suppliers:[],expenses:[]});
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const str=(x:unknown):x is string=>typeof x==='string';
const norm=(x:string)=>x.trim().normalize('NFC').toUpperCase();
function need(ok:unknown,msg:string):asserts ok{if(!ok)throw Error(msg)}
const canonical=(x:unknown)=>JSON.stringify(x,(_k,v)=>obj(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0)):v);
export function parseLedger(input:unknown):Ledger{
 need(obj(input)&&input.version===1&&typeof input.revision==='number'&&Number.isSafeInteger(input.revision)&&input.revision>=0&&Array.isArray(input.suppliers)&&Array.isArray(input.expenses),'Registre dépenses invalide');
 const suppliers:Supplier[]=[],ids=new Set<string>(),ices=new Set<string>();
 for(const s of input.suppliers){need(obj(s)&&str(s.id)&&s.id.trim()&&str(s.name)&&s.name.trim()&&str(s.ice)&&str(s.phone)&&str(s.email),'Fournisseur invalide');need(!ids.has(s.id),'Fournisseur dupliqué');ids.add(s.id);const ice=norm(s.ice);need(!ice||!ices.has(ice),'ICE fournisseur dupliqué');if(ice)ices.add(ice);suppliers.push({id:s.id,name:s.name,ice:s.ice,phone:s.phone,email:s.email})}
 const expenses:Expense[]=[];
 for(const e of input.expenses){need(obj(e)&&str(e.date)&&validExpense(e as unknown as Expense),'Dépense invalide');const d=e as unknown as Expense;need(!d.supplierId||ids.has(d.supplierId),'Fournisseur de dépense absent');expenses.push({id:d.id,date:d.date,label:d.label,category:d.category,supplierId:d.supplierId,supplierName:d.supplierName,reference:d.reference,status:d.status,totalCents:d.totalCents,htCents:d.htCents,payments:d.payments.map(p=>({id:p.id,date:p.date,amountCents:p.amountCents,method:p.method}))})}
 need(input.revision>0||(!suppliers.length&&!expenses.length),'Révision registre invalide');
 need(expenseSummary(expenses,'9999-12-31').finance!==null,'Registre financier incohérent');
 return{version:1,revision:input.revision,suppliers,expenses};
}
export function storedLedger(x:unknown):Ledger{return x===undefined?emptyLedger():parseLedger(x)}
export function applyLedgerCommand(current:Ledger,expectedRevision:number,cmd:LedgerCommand,today=localDate()):Ledger{
 need(validDate(today),'Date de référence invalide');const l=parseLedger(current);need(l.revision===expectedRevision,'Registre modifié dans une autre session : actualisez.');need(Number.isSafeInteger(l.revision+1),'Révision épuisée');
 if(cmd.kind==='supplier'){need(!l.suppliers.some(s=>s.id===cmd.supplier.id),'Fournisseur déjà enregistré');l.suppliers.push(cmd.supplier)}
 else if(cmd.kind==='expense'){const e=cmd.expense;need(validDate(e.date)&&e.date<=today,'Dépense future interdite');need(e.status==='RECORDED'&&e.payments.length===0,'Enregistrer les paiements séparément');need(!l.expenses.some(d=>d.id===e.id),'Dépense déjà enregistrée');const s=l.suppliers.find(s=>s.id===e.supplierId);need(!e.supplierId||s,'Fournisseur introuvable');l.expenses.push({...e,supplierName:s?.name??e.supplierName})}
 else if(cmd.kind==='pay'||cmd.kind==='void'){const i=l.expenses.findIndex(e=>e.id===cmd.id);need(i>=0,'Dépense introuvable');const e=l.expenses[i];need(e.status==='RECORDED','Dépense annulée');if(cmd.kind==='void'){need(!e.payments.length,'Une dépense payée exige une régularisation');l.expenses[i]={...e,status:'VOID'}}else{need(validDate(cmd.payment.date)&&cmd.payment.date<=today&&!e.payments.some(p=>p.date>today),'Règlement futur interdit ou historique à régulariser');l.expenses[i]={...e,payments:[...e.payments,cmd.payment]}}}
 else throw Error('Action registre inconnue');
 return parseLedger({...l,revision:l.revision+1});
}
export async function readLedger(repo:Repository):Promise<Ledger>{return storedLedger(await repo.get('settings',LEDGER_KEY))}
export function mutateLedger(repo:Repository,expectedRevision:number,command:LedgerCommand):Promise<Ledger>{return repo.costTransaction(['settings'],(tx,set,fail)=>{const s=tx.objectStore('settings'),r=s.get(LEDGER_KEY),m=s.get(MODULE_SETTINGS_KEY);let n=2;const finish=()=>{if(--n)return;try{requireModuleEnabled(m.result,'expenses');const next=applyLedgerCommand(storedLedger(r.result),expectedRevision,command);s.put(next,LEDGER_KEY);set(next)}catch(e){fail(e)}};r.onsuccess=finish;m.onsuccess=finish})}
/** Old backups have no ledger: preserve current. New ones cannot remove/overwrite historical records. */
export function restoredLedger(current:Ledger,incoming:Ledger|undefined):Ledger{
 const old=parseLedger(current);if(incoming===undefined)return old;const next=parseLedger(incoming);
 need(next.revision>=old.revision,'Sauvegarde dépenses plus ancienne');
 for(const s of old.suppliers)need(next.suppliers.some(t=>canonical(s)===canonical(t)),'Fournisseur absent ou en conflit');
 for(const e of old.expenses){const t=next.expenses.find(x=>x.id===e.id);need(t,'Dépense absente');const {payments:op,status:os,...fields}=e,{payments:np,status:ns,...newFields}=t;need(canonical(fields)===canonical(newFields)&&!(os==='VOID'&&ns!=='VOID'),'Dépense en conflit');need(op.every((p,i)=>canonical(p)===canonical(np[i])),'Paiement de dépense absent ou en conflit')}
 if(next.revision===old.revision)need(canonical(next)===canonical(old),'Révision dépenses en conflit');
 return next;
}
