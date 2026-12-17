import {extensionLabTarget} from './extensionQualificationScope.ts';
import {PES_IPHONE_MODE,pesIphoneTarget} from './pesIphonePreviewScope.ts';
// OS17 local qualification remains isolated; commercial builds use a separate explicit mode and exact origin pin.
export const OS_QUAL_ORIGIN='http://127.0.0.1:4195';
export type OsScopeMode='os17-qualification'|'os17-rescue-qualification';
export function osQualificationScope(x:{mode:unknown;origin:unknown;pin:unknown;secure:unknown;dev:unknown},mode:OsScopeMode){
 return (mode==='os17-qualification'||mode==='os17-rescue-qualification')&&x.mode===mode&&x.dev===false&&x.secure===true&&x.origin===OS_QUAL_ORIGIN&&x.pin===OS_QUAL_ORIGIN;
}
const scope=()=>({mode:import.meta.env?.MODE,origin:globalThis.location?.origin,pin:import.meta.env?.VITE_FACTEA_OS_QUAL_ORIGIN,secure:globalThis.isSecureContext,dev:import.meta.env?.DEV});
// Commercial-schema rehearsal only: same DB name as DB16, isolated loopback origin.
export const OS_REHEARSAL_ORIGIN='http://127.0.0.1:4193',OS_REHEARSAL_DB='facture-pwa-production-r9';
export function osCommercialRehearsalScope(x:{mode:unknown;origin:unknown;pin:unknown;secure:unknown;dev:unknown},name:unknown,rescue=false){
 return name===OS_REHEARSAL_DB&&x.mode===(rescue?'os17-commercial-rescue-rehearsal':'os17-commercial-rehearsal')&&x.origin===OS_REHEARSAL_ORIGIN&&x.pin===OS_REHEARSAL_ORIGIN&&x.secure===true&&x.dev===false;
}
export const OS_REHEARSAL_MODE=import.meta.env?.MODE==='os17-commercial-rehearsal';
export const OS_REHEARSAL_RESCUE_MODE=import.meta.env?.MODE==='os17-commercial-rescue-rehearsal';
export const osCommercialRehearsalTarget=(name:unknown)=>osCommercialRehearsalScope(scope(),name);
export const OS_RELEASE_ORIGIN='https://facture-pwa.vercel.app';
export function osCommercialReleaseScope(x:{mode:unknown;origin:unknown;pin:unknown;secure:unknown;dev:unknown},name:unknown,rescue=false){
 return name===OS_REHEARSAL_DB&&x.mode===(rescue?'os17-commercial-rescue-release':'os17-commercial-release')&&x.origin===x.pin&&(x.origin===OS_RELEASE_ORIGIN||x.origin===OS_REHEARSAL_ORIGIN)&&x.secure===true&&x.dev===false;
}
export const OS_RELEASE_MODE=import.meta.env?.MODE==='os17-commercial-release';
export const OS_RELEASE_RESCUE_MODE=import.meta.env?.MODE==='os17-commercial-rescue-release';
export const osCommercialReleaseTarget=(name:unknown)=>osCommercialReleaseScope(scope(),name);
export const osCommercialWriterTarget=(name:unknown)=>osCommercialRehearsalTarget(name)||osCommercialReleaseTarget(name);
export const OS_QUAL_MODE=import.meta.env?.MODE==='os17-qualification'||OS_REHEARSAL_MODE||OS_RELEASE_MODE||PES_IPHONE_MODE;
export const OS_RESCUE_QUAL_MODE=import.meta.env?.MODE==='os17-rescue-qualification'||OS_REHEARSAL_RESCUE_MODE||OS_RELEASE_RESCUE_MODE;
export const osQualificationName=(name:unknown):name is string=>typeof name==='string'&&/^factea-docu-lab-u3c-sc16-os04-[a-z0-9-]{1,80}$/.test(name);
export const osCompiledTarget=(name:unknown)=>pesIphoneTarget(name)||osQualificationName(name)&&osQualificationScope(scope(),'os17-qualification')||osCommercialWriterTarget(name)||extensionLabTarget(name);
export const osCompiledRescueTarget=(name:unknown)=>osQualificationName(name)&&osQualificationScope(scope(),'os17-rescue-qualification')||osCommercialRehearsalScope(scope(),name,true)||osCommercialReleaseScope(scope(),name,true);
export function osAdmissionState(version:unknown):'ABSENT'|'MIGRATE'|'READY'|'BLOCKED'{
 return version===undefined||version===0?'ABSENT':version===16?'MIGRATE':version===17?'READY':'BLOCKED';
}
