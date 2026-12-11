import {requestOsEntry,type OsSnapshot} from './osModuleRegistry.ts';
export type CreateIntent='CONTACT'|'ARTICLE'|'PROJECT'|'EXPENSE'|'SUPPLIER'|'SIMULATION'|'REMINDER';
export function universalCreateChoices(s:OsSnapshot,hasClients:boolean){
 return [
 {id:'CONTACT',label:'Nouveau contact',detail:'Fiche client',view:'memory',enabled:!!requestOsEntry(s,'contacts')},
 {id:'ARTICLE',label:'Nouvel article',detail:'Produit ou service du catalogue',view:'memory',enabled:!!requestOsEntry(s,'contacts')},
 {id:'PROJECT',label:'Nouveau dossier',detail:!hasClients?'Créez d’abord un contact':'Dossier lié à un contact',view:'projects',enabled:hasClients&&!!requestOsEntry(s,'projects')},
 {id:'EXPENSE',label:'Nouvelle dépense',detail:'Registre des dépenses',view:'expenses',enabled:!!requestOsEntry(s,'expenses')},
 {id:'SUPPLIER',label:'Nouveau fournisseur',detail:'Répertoire fournisseurs',view:'expenses',enabled:!!requestOsEntry(s,'expenses')},
 {id:'SIMULATION',label:'Nouvelle simulation',detail:'Choisir un modèle Smart Calculator',view:'calculator',enabled:!!requestOsEntry(s,'smart-calculator')},
 {id:'REMINDER',label:'Programmer un rappel',detail:'Choisir une fiche contact enregistrée',view:'memory',enabled:hasClients&&!!requestOsEntry(s,'contacts')}
 ] as const;
}
export function resolveCreateChoice(s:OsSnapshot,hasClients:boolean,id:CreateIntent){const choice=universalCreateChoices(s,hasClients).find(c=>c.id===id);if(!choice?.enabled)throw Error('Création indisponible : module désactivé ou prérequis manquant.');return choice}
