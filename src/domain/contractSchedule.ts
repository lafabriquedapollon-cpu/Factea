import {validDate} from './documents.ts';
export const CONTRACT_FREQUENCIES=['WEEKLY','MONTHLY','QUARTERLY','SEMIANNUAL','ANNUAL'] as const;
export type ContractFrequency=typeof CONTRACT_FREQUENCIES[number];
export type ContractSchedule={version:1;startDate:string;endDate:string|null;frequency:ContractFrequency};
export type ContractOccurrence={index:number;date:string;key:string};
const fail=(s:string):never=>{throw Error(s)};
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const date=(v:unknown):v is string=>typeof v==='string'&&v.slice(0,4)!=='0000'&&validDate(v);
const dayMs=86400000;
const epoch=(s:string)=>Date.parse(s+'T12:00:00Z');
const months:Record<Exclude<ContractFrequency,'WEEKLY'>,number>={MONTHLY:1,QUARTERLY:3,SEMIANNUAL:6,ANNUAL:12};
const leap=(y:number)=>y%4===0&&(y%100!==0||y%400===0);
const days=(y:number,m:number)=>m===2?(leap(y)?29:28):[4,6,9,11].includes(m)?30:31;
const parts=(s:string)=>[Number(s.slice(0,4)),Number(s.slice(5,7)),Number(s.slice(8,10))];
const fmt=(y:number,m:number,d:number)=>String(y).padStart(4,'0')+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');
export const CONTRACT_MAX_PAGE=200;
export function parseContractSchedule(v:unknown):ContractSchedule{
 if(!obj(v)||Object.keys(v).length!==4||!['version','startDate','endDate','frequency'].every(k=>Object.hasOwn(v,k))||v.version!==1||!date(v.startDate)||(v.endDate!==null&&(!date(v.endDate)||v.endDate<v.startDate))||!CONTRACT_FREQUENCIES.includes(v.frequency as ContractFrequency))return fail('Échéancier invalide.');
 return {version:1,startDate:v.startDate,endDate:v.endDate as string|null,frequency:v.frequency as ContractFrequency};
}
/** Original anchor day is retained, even after a short month. Pure civil dates,
 * inclusive end, no timezone/DST dependency or silently rolled dates. */
function at(s:ContractSchedule,i:number):string|null{
 if(!Number.isSafeInteger(i)||i<0)return fail('Index d’échéance invalide.');
 let result:string;
 if(s.frequency==='WEEKLY'){
  const span=epoch('9999-12-31')-epoch(s.startDate);
  if(i>Math.floor(span/(7*dayMs)))return null;
  result=new Date(epoch(s.startDate)+i*7*dayMs).toISOString().slice(0,10);
 }else{
  const [y,m,d]=parts(s.startDate),step=months[s.frequency],base=y*12+m-1;
  if(i>Math.floor((9999*12+11-base)/step))return null;
  const target=base+i*step,year=Math.floor(target/12),month=target%12+1;
  result=fmt(year,month,Math.min(d,days(year,month)));
 }
 return s.endDate!==null&&result>s.endDate?null:result;
}
export function contractDateAt(schedule:unknown,index:number){return at(parseContractSchedule(schedule),index)}
/** Stable business identity, independent of regenerated document IDs. B/C must
 * preserve this pair transactionally, including skipped/canceled occurrences. */
export function occurrenceKey(contractId:string,scheduledDate:string){
 if(typeof contractId!=='string'||!contractId||contractId!==contractId.trim()||contractId.length>200||/[\u0000-\u001f\u007f]/.test(contractId)||!date(scheduledDate))return fail('Identifiant d’échéance invalide.');
 return JSON.stringify([contractId,scheduledDate]);
}
/** Bounded, inclusive range. Jump directly to the first candidate rather than
 * replay years of old obligations. nextDate is the first omitted occurrence
 * in the requested range; callers must continue explicitly, not drop arrears. */
export function contractOccurrences(contractId:string,schedule:unknown,from:string,to:string,limit=CONTRACT_MAX_PAGE){
 const s=parseContractSchedule(schedule);occurrenceKey(contractId,s.startDate);
 if(!date(from)||!date(to)||from>to||!Number.isSafeInteger(limit)||limit<1||limit>CONTRACT_MAX_PAGE)return fail('Période d’échéances invalide.');
 let i=0;
 if(from>s.startDate){
  if(s.frequency==='WEEKLY')i=Math.floor((epoch(from)-epoch(s.startDate))/(7*dayMs));
  else{const [fy,fm]=parts(from),[sy,sm]=parts(s.startDate);i=Math.floor(((fy-sy)*12+fm-sm)/months[s.frequency])}
 }
 let d=at(s,i);
 if(d!==null&&d<from){i++;d=at(s,i)}
 const occurrences:ContractOccurrence[]=[];
 while(d!==null&&d<=to&&occurrences.length<limit){occurrences.push({index:i,date:d,key:occurrenceKey(contractId,d)});i++;d=at(s,i)}
 const nextDate=d!==null&&d<=to?d:null;
 return {occurrences,truncated:nextDate!==null,nextDate};
}
