import {COMPANY_DB_PREFIX,isCompanyId} from '../domain/osCompanyCatalog.ts';
export const OS18_LAB_ORIGIN='http://127.0.0.1:4196';
export function extensionScope(x:{mode:unknown;origin:unknown;secure:unknown;dev:unknown},name:unknown,rescue=false){
 return x.mode===(rescue?'os18-rescue-qualification':'os18-qualification')&&x.origin===OS18_LAB_ORIGIN&&x.secure===true&&x.dev===false&&typeof name==='string'&&/^factea-docu-lab-os18-[a-z0-9-]{1,48}$/.test(name)&&(!name.startsWith(COMPANY_DB_PREFIX)||isCompanyId(name.slice(COMPANY_DB_PREFIX.length)));
}
export function extensionLabTarget(name:unknown,rescue=false){return extensionScope({mode:import.meta.env?.MODE,origin:globalThis.location?.origin,secure:globalThis.isSecureContext,dev:import.meta.env?.DEV},name,rescue)}
export function extensionAdmissionState(version:unknown):'ABSENT'|'MIGRATE'|'READY'|'BLOCKED'{
 return version===undefined||version===0?'ABSENT':version===17?'MIGRATE':version===18?'READY':'BLOCKED';
}
