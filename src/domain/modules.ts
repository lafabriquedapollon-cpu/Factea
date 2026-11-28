import type {Activity} from './businessProfile.ts';

// Stock keeps the existing business profile as its single source of truth.
export const MODULE_IDS=['stock','finance','expenses','assistant'] as const;
export type ModuleId=typeof MODULE_IDS[number];
export const STORED_MODULE_IDS=['finance','expenses','assistant'] as const;
export type StoredModuleId=typeof STORED_MODULE_IDS[number];
export type ModuleSettings={version:1;revision:number;enabled:Record<StoredModuleId,boolean>};
export type ModuleVisibility=Record<ModuleId,boolean>;
export type ModuleCommand={id:StoredModuleId;enabled:boolean};
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const keys=(x:Record<string,unknown>,expected:readonly string[])=>Object.keys(x).length===expected.length&&expected.every(k=>Object.hasOwn(x,k));
const invalid=():never=>{throw Error('Configuration des modules invalide.');};

// Existing R17 users retain all previously available modules, even with no activity.
export const legacyModuleSettings=():ModuleSettings=>({version:1,revision:0,enabled:{finance:true,expenses:true,assistant:true}});
export function parseModuleSettings(input:unknown):ModuleSettings{
 if(!object(input)||!keys(input,['version','revision','enabled'])||input.version!==1||typeof input.revision!=='number'||!Number.isSafeInteger(input.revision)||input.revision<0||!object(input.enabled)||!keys(input.enabled,STORED_MODULE_IDS))return invalid();
 const {finance,expenses,assistant}=input.enabled;
 if(typeof finance!=='boolean'||typeof expenses!=='boolean'||typeof assistant!=='boolean')return invalid();
 return {version:1,revision:input.revision,enabled:{finance,expenses,assistant}};
}
export function storedModuleSettings(input:unknown):ModuleSettings{return input===undefined?legacyModuleSettings():parseModuleSettings(input);}
export function resolveModules(input:unknown,stockEnabled:boolean):ModuleVisibility{
 if(typeof stockEnabled!=='boolean')return invalid();
 return {stock:stockEnabled,...storedModuleSettings(input).enabled};
}
export function applyModuleCommand(input:unknown,expectedRevision:number,command:ModuleCommand):ModuleSettings{
 const current=storedModuleSettings(input);
 if(current.revision!==expectedRevision)throw Error('Modules modifiés : actualisez.');
 if(!object(command)||!keys(command,['id','enabled'])||!STORED_MODULE_IDS.includes(command.id)||typeof command.enabled!=='boolean')return invalid();
 if(current.enabled[command.id]===command.enabled)return current;
 if(current.revision===Number.MAX_SAFE_INTEGER)return invalid();
 return parseModuleSettings({...current,revision:current.revision+1,enabled:{...current.enabled,[command.id]:command.enabled}});
}
export function restoredModuleSettings(current:unknown,incoming:unknown):ModuleSettings|undefined{
 const old=current===undefined?undefined:parseModuleSettings(current);
 if(incoming===undefined)return old;
 const next=parseModuleSettings(incoming);
 if(old&&(next.revision<old.revision||(next.revision===old.revision&&STORED_MODULE_IDS.some(id=>old.enabled[id]!==next.enabled[id]))))throw Error('Restauration refusée : configuration des modules ancienne ou en conflit.');
 return next;
}
// Suggestions are pure and never replace saved settings without explicit confirmation.
export function recommendModules(activity:Activity|null):readonly ModuleId[]{
 switch(activity){
  case 'TRADE':case 'MIXED':return ['stock','finance','expenses'];
  case 'CRAFT':return ['finance','expenses'];
  case 'SERVICES':return ['finance'];
  case 'OTHER':case null:return [];
  default:return invalid();
 }
}
// This is a view policy only. The persistence and command guards are a separate lot.
const MODULE_VIEWS={stock:'stock',treasury:'finance',agenda:'finance',management:'finance',expenses:'expenses',assistant:'assistant'} as const;
export function moduleForView(view:string):ModuleId|undefined{
 return Object.hasOwn(MODULE_VIEWS,view)?MODULE_VIEWS[view as keyof typeof MODULE_VIEWS]:undefined;
}
export function viewAllowed(view:string,visibility:ModuleVisibility):boolean{
 const id=moduleForView(view);return id===undefined||visibility[id];
}
