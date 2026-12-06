// SC-L07A/D: declarative profiles, immutable versioned templates; no user code.
import {record,list,identifier,description,fail} from './inputs.ts';
const PROFILES=['CORE','IMPORT','TRANSFORM','DISTRIBUTE','TENDER','CASH','VAT'] as const;
export type Profile=typeof PROFILES[number];
export type Model={schema:1;id:string;revision:number;name:string;profiles:Profile[]};
const prerequisites:Record<Profile,Profile[]>={CORE:[],IMPORT:['CORE'],TRANSFORM:['CORE'],DISTRIBUTE:['CORE'],TENDER:['CORE'],CASH:['CORE'],VAT:['CORE']};
const ordered=(a:Profile,b:Profile)=>PROFILES.indexOf(a)-PROFILES.indexOf(b);
export function canonical(value:unknown,allowBigInt=false):string{
 let nodes=0;
 function visit(v:unknown,depth:number):string{
  if(++nodes>100000||depth>100)return fail('MODEL_BOUND');
  if(v===null||typeof v==='string'||typeof v==='boolean'||(typeof v==='number'&&Number.isSafeInteger(v)))return JSON.stringify(v);
  if(allowBigInt&&typeof v==='bigint')return JSON.stringify(v.toString());
  if(Array.isArray(v)){if(Object.keys(v).length!==v.length)return fail('LIST');return '['+v.map(x=>visit(x,depth+1)).join(',')+']';}
  if(v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype){
   const o=v as Record<string,unknown>,keys=Object.keys(o).sort();
   if(Reflect.ownKeys(o).length!==keys.length)return fail('MODEL_KEYS');
   return '{'+keys.map(k=>{if(['__proto__','constructor','prototype'].includes(k))return fail('MODEL_KEY');const d=Object.getOwnPropertyDescriptor(o,k);if(!d||!('value'in d))return fail('MODEL_KEY');return JSON.stringify(k)+':'+visit(d.value,depth+1);}).join(',')+'}';
  }
  return fail('MODEL_JSON');
 }
 const s=visit(value,0);if(new TextEncoder().encode(s).length>1024*1024)return fail('WIRE_SIZE');return s;
}
export function readCanonical(s:unknown):unknown{
 if(typeof s!=='string'||s.length>1024*1024||new TextEncoder().encode(s).length>1024*1024)return fail('WIRE_SIZE');
 let v:unknown;try{v=JSON.parse(s);}catch{return fail('WIRE_JSON');}if(canonical(v)!==s)return fail('NONCANONICAL_WIRE');return v;
}
export function parseModel(value:unknown):Model{
 const x=record(value,['schema','id','revision','name','profiles']);
 if(x.schema!==1||typeof x.revision!=='number'||!Number.isSafeInteger(x.revision)||x.revision<1)return fail('MODEL_VERSION');
 const profiles=list(x.profiles,PROFILES.length).map(p=>{if(typeof p!=='string'||!PROFILES.includes(p as Profile))return fail('PROFILE');return p as Profile;});
 if(new Set(profiles).size!==profiles.length||!profiles.includes('CORE'))return fail('PROFILE');
 for(const p of profiles)if(prerequisites[p].some(q=>!profiles.includes(q)))return fail('PROFILE_DEPENDENCY');
 return {schema:1,id:identifier(x.id),revision:x.revision,name:description(x.name),profiles:profiles.sort(ordered)};
}
export function composeModel(id:unknown,name:unknown,profiles:unknown):Model{
 const selected=list(profiles,PROFILES.length).map(p=>{if(typeof p!=='string'||!PROFILES.includes(p as Profile))return fail('PROFILE');return p as Profile;});
 return parseModel({schema:1,id,revision:1,name,profiles:[...new Set<Profile>(['CORE',...selected])]});
}
export function reviseModel(previous:unknown,name:unknown,profiles:unknown):Model{
 const p=parseModel(previous),next=composeModel(p.id,name,profiles);return parseModel({...next,revision:p.revision+1});
}
export function duplicateModel(previous:unknown,id:unknown,name:unknown):Model{
 const p=parseModel(previous);if(p.id===id)return fail('MODEL_ID');return composeModel(id,name,p.profiles);
}
export const builtinModels=()=>[
 composeModel('importDistribution','Import, transformation et distribution',['IMPORT','TRANSFORM','DISTRIBUTE','CASH']),
 composeModel('tenderMorocco','Appels d’offres — BPU/DQE',['TENDER','CASH']),
 composeModel('commerce','Commerce et services',['DISTRIBUTE','VAT','CASH'])
];
// Append-only local catalogue wire; storage transaction boundary belongs to L10.
export function publishModel(catalogue:unknown,draft:unknown):string{
 const old=list(readCanonical(catalogue),500).map(parseModel),m=parseModel(draft);
 const same=old.filter(x=>x.id===m.id);
 if(same.some(x=>x.revision===m.revision)||m.revision!==Math.max(0,...same.map(x=>x.revision))+1)return fail('MODEL_REVISION');
 return canonical([...old,m].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:a.revision-b.revision));
}
export function loadModel(catalogue:unknown,id:unknown,revision:unknown):Model{
 const rows=list(readCanonical(catalogue),500).map(parseModel),key=identifier(id);
 const found=rows.filter(x=>x.id===key&&x.revision===revision);if(found.length!==1)return fail('MODEL_NOT_FOUND');return found[0];
}
