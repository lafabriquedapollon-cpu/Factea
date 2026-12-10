import {OS_MODULE_IDS} from './osModuleRegistry.ts';
import type {OsModuleId,OsModule} from './osModuleRegistry.ts';
export type OsPreferences=Readonly<{version:1;order:readonly OsModuleId[];hidden:readonly OsModuleId[];favorites:readonly OsModuleId[]}>;
const ids=new Set<string>(OS_MODULE_IDS);
const idList=(v:unknown):v is OsModuleId[]=>Array.isArray(v)&&v.length<=OS_MODULE_IDS.length&&v.every(x=>typeof x==='string'&&ids.has(x))&&new Set(v).size===v.length;
export const defaultOsPreferences=():OsPreferences=>({version:1,order:[...OS_MODULE_IDS],hidden:[],favorites:[]});
export function parseOsPreferences(v:unknown):OsPreferences{
 if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Préférences OS invalides.');
 const o=v as Record<string,unknown>;
 if(Object.keys(o).length!==4||!['version','order','hidden','favorites'].every(k=>Object.hasOwn(o,k))||o.version!==1||!idList(o.order)||!idList(o.hidden)||!idList(o.favorites))throw Error('Préférences OS invalides.');
 const {order,hidden,favorites}=o;
 return {version:1,order:[...order,...OS_MODULE_IDS.filter(id=>!order.includes(id))],hidden:[...hidden],favorites:[...favorites]};
}
// Device-local cosmetic settings only. Not DB16 settings, not V15, not permissions.
type StoragePort=Pick<Storage,'getItem'|'setItem'>;
export function osPreferencesKey(repositoryName:string){
 if(typeof repositoryName!=='string'||repositoryName.length===0||repositoryName.length>200)throw Error('Périmètre de préférences invalide.');
 return 'factea-os-ui-v1:'+encodeURIComponent(repositoryName);
}
export function loadOsPreferences(storage:StoragePort,repositoryName:string):OsPreferences{
 try{const value=storage.getItem(osPreferencesKey(repositoryName));if(value===null||value.length>8192)return defaultOsPreferences();return parseOsPreferences(JSON.parse(value));}catch{return defaultOsPreferences();}
}
export function saveOsPreferences(storage:StoragePort,repositoryName:string,value:unknown):boolean{
 try{const parsed=parseOsPreferences(value);storage.setItem(osPreferencesKey(repositoryName),JSON.stringify(parsed));return true;}catch{return false;}
}
export function osHomeModules(catalogue:readonly OsModule[],input:unknown){
 const p=parseOsPreferences(input);
 return p.order.flatMap(id=>{const m=catalogue.find(x=>x.id===id);return m&&m.availability==='active'&&!p.hidden.includes(id)?[{...m,favorite:p.favorites.includes(id)}]:[];});
}
