import type {Client,CommercialDocument} from './types.ts';

export type ProjectStatus='OPEN'|'ARCHIVED';
export type Project={id:string;clientId:string;title:string;description:string;status:ProjectStatus;createdAt:string;updatedAt:string};
export type ProjectLink={documentId:string;projectId:string};
export type ProjectState={version:1;revision:number;projects:Project[];links:ProjectLink[]};
export type ProjectReferences={clients:readonly Pick<Client,'id'>[];documents:readonly Pick<CommercialDocument,'id'|'clientId'>[]};
export type ProjectCommand=
 |{kind:'CREATE';id:string;clientId:string;title:string;description:string}
 |{kind:'EDIT';id:string;title:string;description:string}
 |{kind:'STATUS';id:string;status:ProjectStatus}
 |{kind:'LINK';projectId:string;documentId:string}
 |{kind:'UNLINK';projectId:string;documentId:string};
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const keys=(x:Record<string,unknown>,k:readonly string[])=>Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const id=(x:unknown):x is string=>typeof x==='string'&&x.length>0&&x.length<=200&&x===x.trim();
const title=(x:unknown):x is string=>typeof x==='string'&&x.length>0&&x.length<=160&&x===x.trim();
const desc=(x:unknown):x is string=>typeof x==='string'&&x.length<=2000&&x===x.trim();
const stamp=(x:unknown):x is string=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const status=(x:unknown):x is ProjectStatus=>x==='OPEN'||x==='ARCHIVED';
const invalid=():never=>{throw Error('Dossiers invalides.');};
function readProject(x:unknown):Project{
 if(!obj(x)||!keys(x,['id','clientId','title','description','status','createdAt','updatedAt'])||!id(x.id)||!id(x.clientId)||!title(x.title)||!desc(x.description)||!status(x.status)||!stamp(x.createdAt)||!stamp(x.updatedAt)||x.updatedAt<x.createdAt)return invalid();
 return {id:x.id,clientId:x.clientId,title:x.title,description:x.description,status:x.status,createdAt:x.createdAt,updatedAt:x.updatedAt};
}
function readLink(x:unknown):ProjectLink{
 if(!obj(x)||!keys(x,['documentId','projectId'])||!id(x.documentId)||!id(x.projectId))return invalid();
 return {documentId:x.documentId,projectId:x.projectId};
}
export const emptyProjects=():ProjectState=>({version:1,revision:0,projects:[],links:[]});
export function parseProjectState(input:unknown,refs:ProjectReferences):ProjectState{
 if(!obj(input)||!keys(input,['version','revision','projects','links'])||input.version!==1||typeof input.revision!=='number'||!Number.isSafeInteger(input.revision)||input.revision<0||!Array.isArray(input.projects)||!Array.isArray(input.links))return invalid();
 const clients=new Set(refs.clients.map(x=>x.id)),docs=new Map(refs.documents.map(x=>[x.id,x.clientId]));
 if(clients.size!==refs.clients.length||docs.size!==refs.documents.length)return invalid();
 const projects=input.projects.map(readProject),links=input.links.map(readLink),byId=new Map(projects.map(p=>[p.id,p]));
 if(byId.size!==projects.length||new Set(links.map(l=>l.documentId)).size!==links.length)return invalid();
 for(const p of projects)if(!clients.has(p.clientId))throw Error('Client du dossier introuvable.');
 for(const l of links){const p=byId.get(l.projectId);if(!p||!docs.has(l.documentId)||docs.get(l.documentId)!==p.clientId)throw Error('Lien document/dossier incohérent.');}
 return {version:1,revision:input.revision,projects,links};
}
export function storedProjects(input:unknown,refs:ProjectReferences):ProjectState{return parseProjectState(input===undefined?emptyProjects():input,refs)}
export function applyProjectCommand(input:unknown,expectedRevision:number,command:ProjectCommand,refs:ProjectReferences,now:string):ProjectState{
 const state=storedProjects(input,refs);
 if(expectedRevision!==state.revision)throw Error('Dossiers modifiés : actualisez.');
 if(!obj(command)||!stamp(now))return invalid();
 const find=(key:unknown)=>{const p=state.projects.find(p=>p.id===key);if(!p)throw Error('Dossier introuvable.');return p};
 const open=(key:unknown)=>{const p=find(key);if(p.status!=='OPEN')throw Error('Dossier archivé : rouvrez-le.');return p};
 const finish=()=>{if(state.revision===Number.MAX_SAFE_INTEGER)return invalid();return parseProjectState({...state,revision:state.revision+1},refs)};
 const setProject=(p:Project,next:Project)=>{if(now<p.updatedAt)return invalid();state.projects=state.projects.map(x=>x.id===p.id?next:x);return finish()};
 switch(command.kind){
  case 'CREATE':{
   if(!keys(command,['kind','id','clientId','title','description'])||!id(command.id)||!id(command.clientId)||!title(command.title)||!desc(command.description)||state.projects.some(p=>p.id===command.id))return invalid();
   state.projects.push({id:command.id,clientId:command.clientId,title:command.title,description:command.description,status:'OPEN',createdAt:now,updatedAt:now});return finish();
  }
  case 'EDIT':{
   if(!keys(command,['kind','id','title','description'])||!id(command.id)||!title(command.title)||!desc(command.description))return invalid();
   const p=open(command.id);if(p.title===command.title&&p.description===command.description)return state;
   return setProject(p,{...p,title:command.title,description:command.description,updatedAt:now});
  }
  case 'STATUS':{
   if(!keys(command,['kind','id','status'])||!id(command.id)||!status(command.status))return invalid();
   const p=find(command.id);if(p.status===command.status)return state;return setProject(p,{...p,status:command.status,updatedAt:now});
  }
  case 'LINK':case 'UNLINK':{
   if(!keys(command,['kind','projectId','documentId'])||!id(command.projectId)||!id(command.documentId))return invalid();
   const p=open(command.projectId),doc=refs.documents.find(d=>d.id===command.documentId);
   if(!doc||doc.clientId!==p.clientId)throw Error('Document incompatible avec le client du dossier.');
   const link=state.links.find(l=>l.documentId===command.documentId);
   if(command.kind==='LINK'){if(link?.projectId===p.id)return state;if(link)throw Error('Document déjà rattaché à un autre dossier.');state.links.push({documentId:doc.id,projectId:p.id});}
   else {if(!link)return state;if(link.projectId!==p.id)throw Error('Document rattaché à un autre dossier.');state.links=state.links.filter(l=>l.documentId!==doc.id);}
   return setProject(p,{...p,updatedAt:now});
  }
  default:return invalid();
 }
}
