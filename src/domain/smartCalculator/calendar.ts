// Explicit, versioned simulation calendar. Legacy drafts omit this field and retain exact replay.
import {record,fail} from './inputs.ts';
import {day} from './fiscal.ts';
import type {DemoKind} from './demoExamples.ts';
const importDates=[['asOf','Date de référence des hypothèses','2026-12-06'],['payment','Paiement achat, douane et frais bancaires','2026-12-10'],['labor','Paiement transformation','2026-12-11'],['sale','Encaissement client','2026-12-20']] as const;
const tenderDates=[['lock','Immobilisation de la garantie','2026-12-02'],['aPay','Paiement coût direct A','2026-12-03'],['bPay','Paiement coût direct B','2026-12-04'],['oPay','Paiement charges indirectes','2026-12-05'],['rPay','Paiement aléas','2026-12-06'],['sale','Encaissement client','2026-12-20'],['release','Libération de la garantie','2026-12-22']] as const;
export type ScenarioCalendar={version:1;dates:Record<string,string>};
export function calendarFields(kind:DemoKind){if(kind==='IMPORT_DISTRIBUTION')return importDates;if(kind==='TENDER')return tenderDates;return fail('CALENDAR_KIND');}
export function calendarDefaults(kind:DemoKind,blank=false):ScenarioCalendar{return {version:1,dates:Object.fromEntries(calendarFields(kind).map(([id,,value])=>[id,blank?'':value]))};}
export function parseScenarioCalendar(kind:DemoKind,input:unknown,complete=false):ScenarioCalendar{
 const x=record(input,['version','dates']);if(x.version!==1)return fail('CALENDAR_VERSION');
 const keys=calendarFields(kind).map(([id])=>id),raw=record(x.dates,keys);
 const dates=Object.fromEntries(keys.map(k=>[k,raw[k]===''&&!complete?'':day(raw[k])]));
 if(complete&&kind==='TENDER'&&dates.release<dates.lock)return fail('CALENDAR_GUARANTEE');
 return {version:1,dates};
}
