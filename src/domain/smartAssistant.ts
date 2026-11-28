import type {Client,CatalogItem,CommercialDocument,DocumentType} from './types.ts';
export const ASSISTANT_CONTRACT_VERSION=1 as const;
export const MAX_COMMAND_LENGTH=240;
export const MAX_SEARCH_RESULTS=20;
export type SearchKind='CLIENT'|'ARTICLE'|'DOCUMENT';
export type FinancialMetric='RECEIPTS'|'UNPAID'|'OVERDUE'|'EXPENSES'|'SUPPLIER_DUE'|'CASH_DIFFERENCE';
export type Period='MONTH'|'YEAR'|'ALL'|'TODAY'|'CURRENT';
export type AssistantIntent=
 |{kind:'HELP'}
 |{kind:'SEARCH';entity:SearchKind;query:string}
 |{kind:'FINANCE';metric:FinancialMetric;period:Period}
 |{kind:'DRAFT';documentType:Extract<DocumentType,'DEVIS'|'FACTURE'>;clientQuery:string|null}
 |{kind:'ALERTS'};
export type ParseResult={status:'READY';intent:AssistantIntent}|{status:'CLARIFY';reason:string}|{status:'UNSUPPORTED';reason:string};
const ready=(intent:AssistantIntent):ParseResult=>({status:'READY',intent});
const clarify=(reason:string):ParseResult=>({status:'CLARIFY',reason});
const unsupported=(reason:string):ParseResult=>({status:'UNSUPPORTED',reason});
/** French lexical normalization, not natural-language generation. */
export function assistantNorm(value:string):string{return value.normalize('NFKD').replace(/\p{M}/gu,'').replace(/[’‘]/g,"'").replace(/œ/g,'oe').replace(/Œ/g,'OE').replace(/æ/g,'ae').replace(/Æ/g,'AE').toLowerCase().trim().replace(/\s+/g,' ')}
const financeAliases:ReadonlyArray<{metric:FinancialMetric;aliases:readonly string[];currentOnly:boolean}>=[
 {metric:'RECEIPTS',aliases:['encaissements','recettes','montant encaisse','combien ai-je encaisse'],currentOnly:false},
 {metric:'UNPAID',aliases:['impayes','reste a encaisser','factures impayees'],currentOnly:true},
 {metric:'OVERDUE',aliases:['retards de paiement','factures en retard','creances en retard'],currentOnly:true},
 {metric:'EXPENSES',aliases:['depenses','depenses enregistrees','montant des depenses'],currentOnly:false},
 {metric:'SUPPLIER_DUE',aliases:['reste a regler','dettes fournisseurs','solde fournisseurs'],currentOnly:true},
 {metric:'CASH_DIFFERENCE',aliases:['ecart des flux','entrees moins sorties','flux net enregistre'],currentOnly:false}
];
const suffixes:ReadonlyArray<{suffix:string;period:Period}>=[{suffix:"aujourd'hui",period:'TODAY'},{suffix:'ce mois',period:'MONTH'},{suffix:'cette annee',period:'YEAR'},{suffix:'tout historique',period:'ALL'},{suffix:'toutes periodes',period:'ALL'}];
/** Closed grammar: full-match only. No effects, no execution of input or interpretation as code. */
export function parseAssistantCommand(raw:string):ParseResult{
 if(typeof raw!=='string'||raw.length>MAX_COMMAND_LENGTH||/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u.test(raw))return unsupported('Commande invalide ou trop longue.');
 const s=assistantNorm(raw).replace(/[?!]+$/,'').trim();
 if(!s)return clarify('Choisissez une action ou saisissez une commande.');
 // Reject chained / multiline commands; parameter strings are data only.
 if(/[;\n\r]/.test(s)||/\b(?:puis|ensuite|et aussi)\b/.test(s))return unsupported('Une seule commande à la fois.');
 if(['aide','commandes','que peux-tu faire'].includes(s))return ready({kind:'HELP'});
 if(['alertes','anomalies','points a verifier'].includes(s))return ready({kind:'ALERTS'});
 const search=s.match(/^(?:(?:chercher|rechercher|trouver)\s+)?(client|article|produit|document|facture|devis)\s*[: ]\s*(.*)$/);
 if(search){const q=search[2].trim();if(q.length<2)return clarify('Précisez au moins deux caractères.');return ready({kind:'SEARCH',entity:search[1]==='client'?'CLIENT':['article','produit'].includes(search[1])?'ARTICLE':'DOCUMENT',query:q})}
 if(/^(?:(?:chercher|rechercher|trouver)\s+)?(?:client|article|produit|document|facture|devis)$/.test(s))return clarify('Précisez le nom ou la référence.');
 const draft=s.match(/^(?:preparer|creer|nouveau|nouvelle)\s+(?:un\s+|une\s+)?(devis|facture)(?:\s+pour\s+(.+))?$/);
 if(draft){const q=draft[2]?.trim()??null;return q!==null&&q.length<2?clarify('Précisez le client.'):ready({kind:'DRAFT',documentType:draft[1]==='devis'?'DEVIS':'FACTURE',clientQuery:q})}
 let phrase=s,period:Period|undefined;
 for(const p of suffixes){if(s.endsWith(' '+p.suffix)){phrase=s.slice(0,-p.suffix.length-1);period=p.period;break}}
 const finance=financeAliases.find(a=>a.aliases.includes(phrase));
 if(finance){if(finance.currentOnly&&period&&period!=='TODAY')return clarify('Ce solde est une situation courante, pas un flux de période.');if(!finance.currentOnly&&!period)return clarify('Précisez une période : aujourd’hui, ce mois, cette année ou tout historique.');return ready({kind:'FINANCE',metric:finance.metric,period:finance.currentOnly?'CURRENT':period!})}
 return unsupported('Commande non reconnue. Utilisez les raccourcis proposés.');
}
export type SearchCandidate={id:string;label:string;detail:string;match:'EXACT'|'PREFIX'|'CONTAINS'};
export type SearchResult={status:'NONE'|'UNIQUE'|'AMBIGUOUS'|'INVALID';candidates:SearchCandidate[];total:number;truncated:boolean};
export type SearchSnapshot={clients:readonly Client[];catalog:readonly CatalogItem[];documents:readonly CommercialDocument[]};
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
const rank={EXACT:0,PREFIX:1,CONTAINS:2} as const;
/** Search is advisory. Even UNIQUE is not permission to bind a client or modify anything. */
export function searchAssistant(snapshot:SearchSnapshot,entity:SearchKind,query:string):SearchResult{
 const invalid=():SearchResult=>({status:'INVALID',candidates:[],total:0,truncated:false});
 if(typeof query!=='string'||query.length>MAX_COMMAND_LENGTH)return invalid();
 const q=assistantNorm(query);if(q.length<2)return invalid();
 let rows:{id:string;label:string;detail:string;keys:string[]}[];
 switch(entity){
 case 'CLIENT':rows=snapshot.clients.map(c=>({id:c.id,label:c.company||c.name,detail:[c.name!==c.company?c.name:'',c.ice?'ICE '+c.ice:''].filter(Boolean).join(' · '),keys:[c.name,c.company,c.ice]}));break;
 case 'ARTICLE':rows=snapshot.catalog.map(c=>({id:c.id,label:c.designation,detail:c.unit,keys:[c.designation]}));break;
 case 'DOCUMENT':rows=snapshot.documents.map(d=>({id:d.id,label:d.number||d.type+' · Brouillon',detail:d.client+' · '+d.date+' · '+d.status,keys:[d.number,d.client,d.object]}));break;
 default:return invalid();
 }
 const ids=new Set<string>();const found:SearchCandidate[]=[];
 for(const r of rows){if(typeof r.id!=='string'||!r.id.trim()||ids.has(r.id)||r.keys.some(k=>typeof k!=='string'))return invalid();ids.add(r.id);const keys=r.keys.map(assistantNorm).filter(Boolean);const match=keys.some(k=>k===q)?'EXACT':keys.some(k=>k.startsWith(q))?'PREFIX':keys.some(k=>k.includes(q))?'CONTAINS':null;if(match)found.push({id:r.id,label:r.label,detail:r.detail,match})}
 found.sort((a,b)=>rank[a.match]-rank[b.match]||cmp(assistantNorm(a.label),assistantNorm(b.label))||cmp(a.id,b.id));
 return{status:found.length===0?'NONE':found.length===1?'UNIQUE':'AMBIGUOUS',candidates:found.slice(0,MAX_SEARCH_RESULTS),total:found.length,truncated:found.length>MAX_SEARCH_RESULTS};
}
/** Explicit user selection by ID; duplicate or stale IDs cannot resolve. Return detached data. */
export function resolveAssistantSelection<T extends {id:string}>(rows:readonly T[],selectedId:string):T|null{
 if(typeof selectedId!=='string'||!selectedId.trim())return null;
 const found=rows.filter(r=>r.id===selectedId);return found.length===1?structuredClone(found[0]):null;
}
