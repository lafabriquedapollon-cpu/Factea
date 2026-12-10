// Production DB16 is opt-in and pinned to the sole commercial origin.
// The distinct fixed loopback is exclusively for production-entrypoint CI.
export const SC_RELEASE_DB='facture-pwa-production-r9';
export function simulationReleaseScope(x:{mode:unknown;origin:unknown;pin:unknown;secure:unknown;dev:unknown},mode:'sc-release'|'sc-rescue-release'){
 return x.mode===mode&&x.dev===false&&x.secure===true&&x.origin===x.pin&&(x.origin==='https://facture-pwa.vercel.app'||x.origin==='http://127.0.0.1:4193');
}
const scope=()=>({mode:import.meta.env?.MODE,origin:globalThis.location?.origin,pin:import.meta.env?.VITE_FACTEA_SC_RELEASE_ORIGIN,secure:globalThis.isSecureContext,dev:import.meta.env?.DEV});
export const SC_RELEASE_MODE=import.meta.env?.MODE==='sc-release';
export const scReleaseOrigin=()=>simulationReleaseScope(scope(),'sc-release');
export const scRescueReleaseOrigin=()=>simulationReleaseScope(scope(),'sc-rescue-release');
export const scReleaseTarget=(name:string)=>name===SC_RELEASE_DB&&scReleaseOrigin();
