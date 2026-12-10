import {moduleForView,recommendModules} from './modules.ts';
import type {Activity} from './businessProfile.ts';
import type {ModuleId} from './modules.ts';

// Catalogue projection only: never writes settings, owns no data, grants no authorization.
// Core commercial routes and historic command guards remain authoritative.
export const OS_MODULE_IDS=['commercial','projects','smart-calculator','stock','finance','expenses','profitability','contracts','contacts','assistant','documents','agenda','automations'] as const;
export type OsModuleId=typeof OS_MODULE_IDS[number];
export type OsAvailability='active'|'inactive'|'unavailable'|'coming-soon';
export type OsFlag=boolean|null;
export type OsSnapshot=Readonly<{loaded:boolean;activity:Activity|null;stock:OsFlag;finance:OsFlag;expenses:OsFlag;assistant:OsFlag;projects:OsFlag;profitability:OsFlag;contracts:OsFlag;calculatorAvailable:OsFlag}>;
type LegacyView='home'|'history'|'projects'|'stock'|'treasury'|'expenses'|'profitability'|'contracts'|'memory'|'assistant'|'agenda';
export type OsEntry=Readonly<{kind:'legacy-view';view:LegacyView}|{kind:'assistant-calculator';view:'assistant'}>;
type Definition=Readonly<{id:OsModuleId;title:string;scope:'existing'|'partial'|'future';activation:'core'|'legacy'|'dependent'|'future';dependencies:readonly OsModuleId[];entry:OsEntry|null}>;
const legacy=(view:LegacyView):OsEntry=>({kind:'legacy-view',view});
export const OS_CATALOGUE:readonly Definition[]=[
 {id:'commercial',title:'Gestion commerciale',scope:'existing',activation:'core',dependencies:[],entry:legacy('home')},
 {id:'projects',title:'Dossiers',scope:'existing',activation:'legacy',dependencies:[],entry:legacy('projects')},
 {id:'smart-calculator',title:'Smart Calculator',scope:'existing',activation:'dependent',dependencies:['assistant'],entry:{kind:'assistant-calculator',view:'assistant'}},
 {id:'stock',title:'Stock',scope:'existing',activation:'legacy',dependencies:[],entry:legacy('stock')},
 {id:'finance',title:'Trésorerie',scope:'existing',activation:'legacy',dependencies:[],entry:legacy('treasury')},
 {id:'expenses',title:'Dépenses',scope:'existing',activation:'legacy',dependencies:[],entry:legacy('expenses')},
 {id:'profitability',title:'Rentabilité',scope:'existing',activation:'legacy',dependencies:[],entry:legacy('profitability')},
 {id:'contracts',title:'Contrats',scope:'existing',activation:'legacy',dependencies:[],entry:legacy('contracts')},
 {id:'contacts',title:'Contacts',scope:'partial',activation:'core',dependencies:[],entry:legacy('memory')},
 {id:'assistant',title:'Assistant',scope:'existing',activation:'legacy',dependencies:[],entry:legacy('assistant')},
 {id:'documents',title:'Bibliothèque documentaire',scope:'future',activation:'future',dependencies:[],entry:null},
 {id:'agenda',title:'Agenda financier',scope:'partial',activation:'dependent',dependencies:['finance'],entry:legacy('agenda')},
 {id:'automations',title:'Automatisations',scope:'future',activation:'future',dependencies:[],entry:null}
] as const;
export type OsModule=Readonly<Definition & {availability:OsAvailability;recommended:boolean;canRequestActivation:boolean}>;
const flag=(v:OsFlag):OsAvailability=>v===true?'active':v===false?'inactive':'unavailable';
const validFlag=(v:unknown):v is OsFlag=>v===true||v===false||v===null;
export function projectOsCatalogue(s:OsSnapshot):readonly OsModule[]{
 if(!s||typeof s.loaded!=='boolean'||!['CRAFT','SERVICES','TRADE','MIXED','OTHER',null].includes(s.activity)||![s.stock,s.finance,s.expenses,s.assistant,s.projects,s.profitability,s.contracts,s.calculatorAvailable].every(validFlag))throw Error('Projection des modules invalide.');
 const suggestions=recommendModules(s.activity);
 const states:Record<OsModuleId,OsAvailability>={
  commercial:s.loaded?'active':'unavailable',contacts:s.loaded?'active':'unavailable',
  projects:flag(s.projects),stock:flag(s.stock),finance:flag(s.finance),expenses:flag(s.expenses),assistant:flag(s.assistant),
  profitability:flag(s.profitability),contracts:flag(s.contracts),agenda:flag(s.finance),
  'smart-calculator':s.calculatorAvailable!==true||s.assistant===null?'unavailable':flag(s.assistant),
  documents:'coming-soon',automations:'coming-soon'
 };
 return OS_CATALOGUE.map(d=>{
  const availability=d.scope==='future'?'coming-soon':s.loaded?states[d.id]:'unavailable';
  const recommended=suggestions.includes(d.id as ModuleId)||(d.id==='projects'&&['CRAFT','SERVICES','MIXED'].includes(s.activity??''));
  return {...d,availability,recommended,canRequestActivation:d.activation==='legacy'&&(availability==='active'||availability==='inactive')};
 });
}
// Entry is a request to existing navigation, not a bypass of refresh/CAS/persistence guards.
export function requestOsEntry(s:OsSnapshot,id:unknown):OsEntry|null{
 const m=projectOsCatalogue(s).find(x=>x.id===id);
 if(!m||m.availability!=='active'||!m.entry)return null;
 const old=moduleForView(m.entry.view);
 if(old&&s[old]!==true)return null;
 return {...m.entry};
}

/** Historic gated routes only. Profitability retains its workspace-level refusal and editor return semantics. */
export function legacyOsGate(view:string):OsModuleId|null{
 if(view==='projects'||view==='contracts')return view;
 return moduleForView(view)??null;
}
export function legacyOsViewAllowed(view:string,s:OsSnapshot):boolean{
 const id=legacyOsGate(view);
 return id===null||projectOsCatalogue(s).some(m=>m.id===id&&m.availability==='active');
}
