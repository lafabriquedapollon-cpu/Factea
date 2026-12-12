import type {AgendaSnapshot} from './osAgenda.ts';
import {validDate} from './documents.ts';
import {classifyDue,type DueBucket} from './treasury.ts';

export const INTELLIGENCE_VERSION=1 as const;
export const MAX_INSIGHTS=50;
export type InsightRules=Readonly<{version:1;reminders:boolean;receivables:boolean;missingDue:boolean;horizon:0|7|30}>;
export type Insight=Readonly<{
 code:'REMINDER_DUE'|'RECEIVABLE_DUE'|'RECEIVABLE_DATE_MISSING'|'RECEIVABLE_DATE_INVALID';
 target:{kind:'REMINDER'|'INVOICE';id:string};
 priority:'OVERDUE'|'TODAY'|'UPCOMING'|'REVIEW';
 dueDate:string|null;
 basis:string;
 remainingCents?:number;
}>;
export type InsightResult={status:'INVALID';reason:'RULES'|'SNAPSHOT'}|{status:'READY';today:string;revision:number;finance:AgendaSnapshot['finance'];total:number;counts:Record<Insight['priority'],number>;truncated:boolean;items:Insight[]};
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:Record<string,unknown>,keys:string)=>Object.keys(x).sort().join(',')===keys;
export const defaultInsightRules=():InsightRules=>({version:1,reminders:true,receivables:true,missingDue:true,horizon:7});
export function parseInsightRules(x:unknown):InsightRules|null{
 if(!object(x)||!exact(x,'horizon,missingDue,receivables,reminders,version')||x.version!==1||typeof x.reminders!=='boolean'||typeof x.receivables!=='boolean'||typeof x.missingDue!=='boolean'||(x.horizon!==0&&x.horizon!==7&&x.horizon!==30))return null;
 return {version:1,reminders:x.reminders,receivables:x.receivables,missingDue:x.missingDue,horizon:x.horizon};
}
const rank={OVERDUE:0,TODAY:1,UPCOMING:2,REVIEW:3} as const;
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
const priority=(bucket:DueBucket|null,horizon:InsightRules['horizon']):Insight['priority']|null=>
 bucket==='OVERDUE'?'OVERDUE':bucket==='TODAY'?'TODAY':bucket==='NEXT_7'&&horizon>=7||bucket==='NEXT_30'&&horizon===30?'UPCOMING':null;
const invalid=():InsightResult=>({status:'INVALID',reason:'SNAPSHOT'});
/** A projection of the existing agenda, not an independent financial engine or action executor. */
export function projectIntelligence(snapshot:AgendaSnapshot,rawRules:unknown):InsightResult{
 const rules=parseInsightRules(rawRules);if(!rules)return{status:'INVALID',reason:'RULES'};
 if(!snapshot||typeof snapshot.today!=='string'||!validDate(snapshot.today)||!Number.isSafeInteger(snapshot.revision)||snapshot.revision<0||!Array.isArray(snapshot.items)||!['READY','DISABLED','INVALID'].includes(snapshot.finance))return invalid();
 const items:Insight[]=[],seen=new Set<string>();
 for(const row of snapshot.items){
  if(!row||(row.kind!=='REMINDER'&&row.kind!=='INVOICE')||typeof row.id!=='string'||!row.id.trim()||typeof row.dueDate!=='string')return invalid();
  const key=JSON.stringify([row.kind,row.id]);if(seen.has(key))return invalid();seen.add(key);
  const target={kind:row.kind,id:row.id};
  if(row.kind==='REMINDER'){
   if(!['OPEN','DONE','CANCELLED'].includes(row.status)||!['ACTIVE','ARCHIVED','ORPHAN','DISABLED'].includes(row.availability)||!validDate(row.dueDate))return invalid();
   if(row.status!=='OPEN'){if(row.bucket!==null)return invalid();continue}
   if(row.bucket!==classifyDue({date:row.dueDate,dueDate:row.dueDate},snapshot.today).bucket)return invalid();
   if(!rules.reminders||row.availability!=='ACTIVE')continue;
   const p=priority(row.bucket,rules.horizon);
   if(p)items.push({code:'REMINDER_DUE',target,priority:p,dueDate:row.dueDate,basis:'Rappel ouvert et cible active, selon agenda local OS-04.'});
  }else{
   // The agenda is responsible for the financial guards and source document date.
   if(snapshot.finance!=='READY'||!Number.isSafeInteger(row.remainingCents)||row.remainingCents<=0)return invalid();
   if(row.bucket==='UNDATED'){if(row.dueDate!=='')return invalid()}
   else if(row.bucket==='INVALID_DUE'){if(!row.dueDate)return invalid()}
   else if(!validDate(row.dueDate)||row.bucket!==classifyDue({date:row.dueDate,dueDate:row.dueDate},snapshot.today).bucket)return invalid();
   if(row.bucket==='UNDATED'||row.bucket==='INVALID_DUE'){
    if(rules.missingDue)items.push({code:row.bucket==='UNDATED'?'RECEIVABLE_DATE_MISSING':'RECEIVABLE_DATE_INVALID',target,priority:'REVIEW',dueDate:null,basis:'Facture active avec reste dû ; échéance absente ou invalide selon trésorerie R13.',remainingCents:row.remainingCents});
   }else{
    const p=priority(row.bucket,rules.horizon);
    if(rules.receivables&&p)items.push({code:'RECEIVABLE_DUE',target,priority:p,dueDate:row.dueDate,basis:'Reste dû et classe d’échéance calculés par trésorerie R13, à la date de situation.',remainingCents:row.remainingCents});
   }
  }
 }
 items.sort((a,b)=>rank[a.priority]-rank[b.priority]||cmp(a.dueDate??'',b.dueDate??'')||cmp(a.code,b.code)||cmp(a.target.id,b.target.id));
 const counts={OVERDUE:0,TODAY:0,UPCOMING:0,REVIEW:0};for(const item of items)counts[item.priority]++;
 return{status:'READY',today:snapshot.today,revision:snapshot.revision,finance:snapshot.finance,total:items.length,counts,truncated:items.length>MAX_INSIGHTS,items:items.slice(0,MAX_INSIGHTS)};
}
