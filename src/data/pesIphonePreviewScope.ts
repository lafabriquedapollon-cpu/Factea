// Separate QA mode. No production or loopback release permission is changed.
export const PES_IPHONE_ORIGIN='https://factea-osqa-pes-r75-c8986482.vercel.app';
export const PES_IPHONE_DB='factea-docu-lab-u3c-sc16-os04-pes-r75-iphone';
export const PES_IPHONE_MODE=import.meta.env?.MODE==='pes-iphone-preview';
export function pesIphoneScope(x:{mode:unknown;origin:unknown;pin:unknown;secure:unknown;dev:unknown;enabled:unknown},name:unknown){
 return x.mode==='pes-iphone-preview'&&x.enabled==='1'&&x.dev===false&&x.secure===true&&x.pin===PES_IPHONE_ORIGIN&&x.origin===PES_IPHONE_ORIGIN&&name===PES_IPHONE_DB;
}
export const pesIphoneTarget=(name:unknown)=>pesIphoneScope({mode:import.meta.env?.MODE,origin:globalThis.location?.origin,pin:import.meta.env?.VITE_FACTEA_PES_IPHONE_ORIGIN,secure:globalThis.isSecureContext,dev:import.meta.env?.DEV,enabled:import.meta.env?.VITE_FACTEA_PES_IPHONE},name);
