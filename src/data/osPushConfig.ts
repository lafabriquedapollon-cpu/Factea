import {pushPilotOrigin} from '../domain/osPushClient.ts';
import {OS_RELEASE_ORIGIN,OS_REHEARSAL_ORIGIN,OS_REHEARSAL_DB} from './osQualificationScope.ts';
export type PushConfig=Readonly<{origin:string;publicKey:string}>;
export function parsePushPublicKey(raw:unknown):Uint8Array<ArrayBuffer>|null{
 if(typeof raw!=='string'||!/^[A-Za-z0-9_-]{87}$/.test(raw))return null;
 try{const b=Uint8Array.from(atob(raw.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0));return b.length===65&&b[0]===4&&btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')===raw?b:null}catch{return null}
}
export function pushConfig(name:string):PushConfig|null{
 const env=import.meta.env,origin=pushPilotOrigin(env?.VITE_FACTEA_PUSH_ORIGIN),publicKey=env?.VITE_FACTEA_PUSH_PUBLIC_KEY;
 if(name!==OS_REHEARSAL_DB||env?.MODE!=='os17-commercial-release'||env?.DEV!==false||env?.VITE_FACTEA_PUSH_ENABLED!=='1'||!globalThis.isSecureContext||!origin||!parsePushPublicKey(publicKey))return null;
 const page=globalThis.location?.origin;
 if(page!==env.VITE_FACTEA_OS_QUAL_ORIGIN)return null;
 if(page===OS_REHEARSAL_ORIGIN&&env.VITE_FACTEA_PUSH_LAB==='1'&&origin==='https://factea-push-lab.invalid-test.workers.dev')return {origin,publicKey};
 if(page===OS_RELEASE_ORIGIN&&env.VITE_FACTEA_PUSH_LAB!=='1'&&origin!=='https://factea-push-lab.invalid-test.workers.dev')return {origin,publicKey};
 return null;
}
