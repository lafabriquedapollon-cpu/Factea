import {ACTIVITIES,type Activity} from './businessProfile.ts';
export const EXTENSION_MODULES=['contacts','projects'] as const;
export const FIELD_TYPES=['TEXT','NUMBER','DATE','BOOLEAN'] as const;
export type ExtensionModule=typeof EXTENSION_MODULES[number];
export type FieldType=typeof FIELD_TYPES[number];
export type CustomField=Readonly<{id:string;label:string;type:FieldType}>;
export type ModuleFields=Readonly<{module:ExtensionModule;fields:readonly CustomField[]}>;
export type BusinessConfiguration=Readonly<{version:1;id:string;label:string;activity:Activity;modules:readonly ModuleFields[]}>;
export const MAX_FIELDS_PER_MODULE=20;
export const MAX_CONFIGURATIONS=30;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-z][a-z0-9_-]{0,47}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const label=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=80&&v===v.trim()&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v)&&v.normalize('NFKD').replace(/\p{M}/gu,'').trim().length>0;
const labelKey=(s:string)=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/gu,' ');
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
export function parseBusinessConfiguration(raw:unknown):BusinessConfiguration|null{
 if(!record(raw)||!exact(raw,['version','id','label','activity','modules'])||raw.version!==1||!id(raw.id)||!label(raw.label)||!ACTIVITIES.includes(raw.activity as Activity)||!Array.isArray(raw.modules)||raw.modules.length===0||raw.modules.length>EXTENSION_MODULES.length)return null;
 const seenModules=new Set<ExtensionModule>(),modules:ModuleFields[]=[];
 for(const m of raw.modules){
  if(!record(m)||!exact(m,['module','fields'])||!EXTENSION_MODULES.includes(m.module as ExtensionModule)||seenModules.has(m.module as ExtensionModule)||!Array.isArray(m.fields)||m.fields.length===0||m.fields.length>MAX_FIELDS_PER_MODULE)return null;
  const module=m.module as ExtensionModule;seenModules.add(module);
  const ids=new Set<string>(),labels=new Set<string>(),fields:CustomField[]=[];
  for(const f of m.fields){
   if(!record(f)||!exact(f,['id','label','type'])||!id(f.id)||!label(f.label)||!FIELD_TYPES.includes(f.type as FieldType)||ids.has(f.id)||labels.has(labelKey(f.label)))return null;
   ids.add(f.id);labels.add(labelKey(f.label));fields.push({id:f.id,label:f.label,type:f.type as FieldType});
  }
  modules.push({module,fields});
 }
 modules.sort((a,b)=>cmp(a.module,b.module));
 return{version:1,id:raw.id,label:raw.label,activity:raw.activity as Activity,modules};
}
export function parseConfigurationLibrary(raw:unknown):readonly BusinessConfiguration[]|null{
 if(!Array.isArray(raw)||raw.length>MAX_CONFIGURATIONS)return null;
 const result:BusinessConfiguration[]=[],ids=new Set<string>(),labels=new Set<string>();
 for(const item of raw){const c=parseBusinessConfiguration(item);if(!c||ids.has(c.id)||labels.has(c.activity+':'+labelKey(c.label)))return null;ids.add(c.id);labels.add(c.activity+':'+labelKey(c.label));result.push(c)}
 return result.sort((a,b)=>cmp(a.id,b.id));
}
/** Preview only. No activation, storage, permissions or implicit business-data changes. */
export function previewBusinessConfiguration(raw:unknown,selection:unknown,activity:Activity,module:ExtensionModule):readonly CustomField[]|null{
 const library=parseConfigurationLibrary(raw);
 if(!library||!id(selection)||!ACTIVITIES.includes(activity)||!EXTENSION_MODULES.includes(module))return null;
 const selected=library.find(c=>c.id===selection&&c.activity===activity);
 return selected?.modules.find(m=>m.module===module)?.fields??null;
}
