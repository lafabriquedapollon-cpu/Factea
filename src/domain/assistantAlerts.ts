import type {CatalogItem,Client,CommercialDocument} from './types.ts';
import type {Expense} from './expenses.ts';
import {treasurySummary} from './treasury.ts';
import {expenseSummary} from './expenses.ts';
import {validDate} from './documents.ts';
import {assistantNorm} from './smartAssistant.ts';
export type Advice={code:string;entity:'DOCUMENT'|'EXPENSE'|'CLIENT'|'ARTICLE'|'DATA';id:string;message:string;basis:string};
export type Suggestion={entity:'CLIENT'|'ARTICLE';id:string;label:string;usageCount:number;lastUpdated:string;basis:string};
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
const safeCount=(n:number)=>Number.isSafeInteger(n)&&n>=0;
const MAX=20;
/** Ranking uses saved usage count and update timestamp only, never learns or mutates data. */
export function suggestFrequent(clients:readonly Client[],catalog:readonly CatalogItem[],today:string){
 if(!validDate(today))return{ok:false as const,reason:'Date invalide'};
 const candidates:Suggestion[]=[];
 for(const [entity,rows] of [['CLIENT',clients],['ARTICLE',catalog]] as const){
 const ids=new Set<string>();for(const r of rows){if(!r.id||ids.has(r.id)||!safeCount(r.usageCount))return{ok:false as const,reason:'Identifiants ou fréquence invalides'};ids.add(r.id);const date=r.updatedAt.slice(0,10);if(!r.usageCount||!validDate(date)||date>today)continue;
 const label='designation' in r?r.designation:r.company||r.name;if(!label.trim())continue;
 candidates.push({entity,id:r.id,label,usageCount:r.usageCount,lastUpdated:date,basis:'Nombre d’utilisations enregistré, puis date de mise à jour (pas une prédiction).'});
 }}
 candidates.sort((a,b)=>b.usageCount-a.usageCount||cmp(b.lastUpdated,a.lastUpdated)||cmp(a.entity,b.entity)||cmp(a.id,b.id));
 return{ok:true as const,total:candidates.length,items:candidates.slice(0,MAX)};
}
export function assistantAlerts(docs:readonly CommercialDocument[],expenses:readonly Expense[],clients:readonly Client[],catalog:readonly CatalogItem[],today:string){
 if(!validDate(today))return{ok:false as const,reason:'Date invalide'};
 const alerts:Advice[]=[];const add=(code:string,entity:Advice['entity'],id:string,message:string,basis:string)=>alerts.push({code,entity,id,message,basis});
 try{const t=treasurySummary(docs,today),e=expenseSummary(expenses,today);
 for(const x of t.issues)add(x.code,'DOCUMENT',x.documentId,'Facturation : '+x.code,'Contrôle trésorerie R13.');
 for(const x of e.issues)if(x.code!=='UNKNOWN_HT')add(x.code,'EXPENSE',x.id,'Dépenses : '+x.code,'Contrôle dépenses R14.');
 if(!t.finance||!e.finance)add('FINANCE_BLOCKED','DATA','','Agrégat financier indisponible.','Une incohérence bloque les moteurs existants.');
 if(t.finance)for(const r of t.rows)if(r.bucket==='OVERDUE'||r.bucket==='UNDATED')add(r.bucket==='OVERDUE'?'OVERDUE':'UNDATED','DOCUMENT',r.document.id,r.bucket==='OVERDUE'?'Échéance dépassée.':'Échéance non renseignée.','Facture active avec reste dû selon R13.');
 const groups=new Map<string,Client[]>();for(const c of clients){const n=assistantNorm(c.company||c.name);if(!n)continue;groups.set(n,[...(groups.get(n)??[]),c])}for(const rows of groups.values())if(rows.length>1)for(const r of rows)add('POSSIBLE_HOMONYM','CLIENT',r.id,'Nom client partagé : vérifier les fiches.','Nom normalisé identique ; aucun rapprochement automatique.');
 const items=new Map<string,CatalogItem[]>();for(const a of catalog){const n=assistantNorm(a.designation);items.set(n,[...(items.get(n)??[]),a])}
 // Compare draft prices only to unambiguous catalog reference; historical price is not a correct-price oracle.
 for(const doc of docs)if(doc.status==='DRAFT')for(const l of doc.lines){const matches=items.get(assistantNorm(l.designation));if(matches?.length!==1||!assistantNorm(l.unit)||assistantNorm(l.unit)!==assistantNorm(matches[0].unit))continue;const p=matches[0].lastUnitPriceHT;if(!Number.isFinite(p)||p<=0||!Number.isFinite(l.unitPriceHT)||l.unitPriceHT<0)continue;if(Math.abs(l.unitPriceHT-p)/p>=0.20)add('PRICE_VARIATION','DOCUMENT',doc.id,'Prix HT différent du dernier tarif catalogue (≥ 20 %).','Seuil indicatif, même désignation et unité, référence unique : '+l.designation+' ; vérifier unité, TVA et contexte.')}
 }catch{return{ok:false as const,reason:'Données incohérentes'}};
 const unique=new Map(alerts.map(a=>[JSON.stringify([a.code,a.entity,a.id,a.basis]),a]));const sorted=[...unique.values()].sort((a,b)=>cmp(a.code,b.code)||cmp(a.entity,b.entity)||cmp(a.id,b.id)||cmp(a.basis,b.basis));return{ok:true as const,total:sorted.length,items:sorted.slice(0,MAX),truncated:sorted.length>MAX};
}
