// SC-L10A: headless single-draft autosave coordinator. No timers, UI, network or storage authority.
// The caller chooses the debounce interval; the injected writer is the already guarded DB16 CAS.
import {parseSimulationDraft,parseSimulationRegistry,type SimulationDraft,type SimulationRegistry} from './registry.ts';
import {canonical} from './models.ts';
import {fail,identifier} from './inputs.ts';
type Writer=(expected:number,command:unknown)=>Promise<SimulationRegistry>;
type Status='SAVED'|'DIRTY'|'SAVING'|'VALIDATING'|'BLOCKED';
export function createDraftSession(input:unknown,idInput:unknown,write:Writer){
 let registry=parseSimulationRegistry(input);const id=identifier(idInput);
 const find=(r:SimulationRegistry)=>r.simulations.find(s=>s.id===id)??fail('SC_SESSION_MISSING');
 let local=structuredClone(find(registry).draft),status:Status='SAVED',problem:string|null=null;
 let active:Promise<void>|null=null;
 const equal=(a:SimulationDraft,b:SimulationDraft)=>canonical(a)===canonical(b);
 const dirty=()=>!equal(local,find(registry).draft);
 const state=()=>({status,problem,draft:structuredClone(local),registryRevision:registry.revision,draftRevision:find(registry).revision,dirty:dirty(),validated:!dirty()&&find(registry).versions.some(v=>v.revision===find(registry).revision)});
 function block(error:unknown):never{status='BLOCKED';problem=error instanceof Error?error.message:'SC_SESSION_WRITE';throw error;}
 function edit(input:unknown){if(status==='VALIDATING')return fail('SC_SESSION_BUSY');local=parseSimulationDraft(input);if(status!=='BLOCKED'&&status!=='SAVING')status=dirty()?'DIRTY':'SAVED';return state();}
 function admit(next:unknown,draft:SimulationDraft,validate:boolean){
  const r=parseSimulationRegistry(next),before=find(registry),row=find(r);
  if(r.revision!==registry.revision+1||row.revision!==before.revision+(validate?0:1)||!equal(row.draft,draft))return fail('SC_SESSION_RECEIPT');
  if(validate&&!row.versions.some(v=>v.revision===row.revision))return fail('SC_SESSION_RECEIPT');
  if(before.versions.some((v,i)=>canonical(v)!==canonical(row.versions[i])))return fail('SC_SESSION_RECEIPT');
  registry=r;
 }
 function flush():Promise<void>{
  if(status==='BLOCKED')return Promise.reject(Error(problem??'SC_SESSION_BLOCKED'));
  if(status==='VALIDATING')return Promise.reject(Error('SC_SESSION_BUSY'));
  if(active)return active;
  if(!dirty())return Promise.resolve();
  status='SAVING';
  const task=Promise.resolve().then(async()=>{
   let writes=0;
   try{
    while(dirty()){
     // Coalesce edits made during each transaction; bound the work of one flush.
     if(++writes>32){status='DIRTY';return;}
     const snapshot=structuredClone(local),expectedRevision=find(registry).revision;
     admit(await write(registry.revision,{kind:'AUTOSAVE',id,expectedRevision,draft:snapshot}),snapshot,false);
    }
    status='SAVED';problem=null;
   }catch(e){block(e);}
  });
  active=task.finally(()=>{active=null;});
  return active;
 }
 async function validate(reviewedAt:string,acknowledged:boolean){
  if(status==='BLOCKED'||active||dirty()||status!=='SAVED')return fail('SC_SESSION_NOT_SAVED');
  if(!acknowledged)return fail('SC_REVIEW');
  const snapshot=structuredClone(local),expectedRevision=find(registry).revision;
  if(find(registry).versions.some(v=>v.revision===expectedRevision))return fail('SC_REVIEW');
  status='VALIDATING';
  try{admit(await write(registry.revision,{kind:'VALIDATE',id,expectedRevision,reviewedAt,acknowledged:true}),snapshot,true);status='SAVED';problem=null;}
  catch(e){block(e);}
 }
 // A conflict is sticky; keep the local draft readable. Reopening/reconciling is explicit.
 return {state,edit,flush,validate};
}
