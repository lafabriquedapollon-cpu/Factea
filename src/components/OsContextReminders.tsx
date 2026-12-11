import {useEffect,useRef,useState} from 'react';
import {readOsContextReminderLab,mutateOsContextReminderLab} from '../data/archiveRepository.ts';
import {osCompiledTarget} from '../data/osQualificationScope.ts';
import {reminderDueDate,type ReminderDelay} from '../domain/osContext.ts';
import {type ReminderCommand,type ReminderTarget} from '../domain/osReminderRegistry.ts';
import {localDate} from '../domain/documents.ts';
import './OsContextReminders.css';
type Snapshot=Awaited<ReturnType<typeof readOsContextReminderLab>>;
type Form={kind:'CREATE'}|{kind:'RESCHEDULE';id:string};
export function OsContextReminders({name,target,disabled=false}:{name:string;target:ReminderTarget;disabled?:boolean}){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[form,setForm]=useState<Form|null>(null),[delay,setDelay]=useState<ReminderDelay>({kind:'WEEK'}),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[stale,setStale]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[limit,setLimit]=useState(10);
 const lock=useRef(false),alive=useRef(false),channel=useRef<BroadcastChannel|null>(null),epoch=useRef(0),changeEpoch=useRef(0);
 const read=async()=>{const current=++epoch.current,changes=changeEpoch.current;const next=await readOsContextReminderLab(name,target);if(alive.current&&current===epoch.current){setSnapshot(next);setStale(changeEpoch.current!==changes)}};
 const run=async(fn:()=>Promise<void>)=>{if(lock.current||disabled)return;lock.current=true;setBusy(true);setError('');setNotice('');try{if(!osCompiledTarget(name))throw Error('Rappels indisponibles sur cette origine');await fn()}catch(e){if(alive.current)setError(e instanceof Error?e.message:String(e))}finally{lock.current=false;if(alive.current)setBusy(false)}};
 useEffect(()=>{alive.current=true;void read().catch(e=>{if(alive.current)setError(String(e))});if(typeof BroadcastChannel!=='undefined'){const bc=new BroadcastChannel('factea-os17-reminders:'+name);channel.current=bc;bc.onmessage=()=>{changeEpoch.current++;setStale(true)}}return()=>{alive.current=false;epoch.current++;channel.current?.close();channel.current=null}},[name,target.kind,target.id,target.createdAt]);
 const today=localDate();let due='';try{due=reminderDueDate(today,delay)}catch{}
 const begin=(f:Form)=>{setForm(f);setDelay({kind:'WEEK'});setReason('');setNotice('');setError('')};
 const execute=(command:ReminderCommand)=>void run(async()=>{if(!snapshot||stale)throw Error('Actualisez les rappels avant de continuer.');try{
  await mutateOsContextReminderLab(name,snapshot.revision,target,command,localDate(),new Date().toISOString());
 }catch(e){setStale(true);throw e}
 channel.current?.postMessage('changed');setForm(null);setReason('');await read();if(alive.current)setNotice(command.kind==='CREATE'?'Rappel créé.':command.kind==='RESCHEDULE'?'Rappel reporté.':command.kind==='DONE'?'Rappel clôturé.':'Rappel annulé.');
 });
 const rows=[...(snapshot?.rows??[])].sort((a,b)=>Number(a.status!=='OPEN')-Number(b.status!=='OPEN')||a.dueDate.localeCompare(b.dueDate)||a.id.localeCompare(b.id));
 const locked=disabled||busy||stale||!snapshot;
 if(!osCompiledTarget(name))return null;
 return <section className="os-context-reminders" aria-label="Rappels contextuels"><header><div><h3>Rappels</h3><p>Échéances de cette fiche · sur cet appareil</p></div><strong>{snapshot?rows.filter(r=>r.status==='OPEN').length:'—'} ouvert(s)</strong></header>
 {stale&&<p role="status" className="os-reminder-warning">Les données ont changé. Actualisez avant de continuer.</p>}
 <div className="os-reminder-actions"><button type="button" disabled={disabled||busy} onClick={()=>void run(read)}>Actualiser les rappels</button><button type="button" className="primary" disabled={locked||!snapshot?.canSchedule||!!form} onClick={()=>begin({kind:'CREATE'})}>+ Ajouter un rappel</button></div>
 {form&&<fieldset className="os-reminder-form" disabled={locked}><legend>{form.kind==='CREATE'?'Nouveau rappel':'Reporter le rappel'}</legend><label>Délai<select aria-label="Délai" value={delay.kind} onChange={e=>{const k=e.target.value;if(k==='DATE')setDelay({kind:'DATE',date:today});else if(k==='WEEK'||k==='MONTHS_12'||k==='MONTHS_24')setDelay({kind:k})}}><option value="WEEK">1 semaine</option><option value="MONTHS_12">12 mois</option><option value="MONTHS_24">24 mois</option><option value="DATE">Autre date</option></select></label>{delay.kind==='DATE'&&<label>Date personnalisée<input type="date" min={today} value={delay.date} onChange={e=>setDelay({kind:'DATE',date:e.target.value})}/></label>}{form.kind==='CREATE'&&<label>Motif (facultatif)<textarea maxLength={500} rows={2} placeholder="Ex. Relancer le contact" value={reason} onChange={e=>setReason(e.target.value)}/></label>}<p className="os-reminder-date">Échéance : {due||'Date invalide'}</p><div className="os-reminder-actions"><button type="button" onClick={()=>setForm(null)}>Abandonner</button><button type="button" className="primary" disabled={!due||!snapshot?.canSchedule} onClick={()=>execute(form.kind==='CREATE'?{kind:'CREATE',id:crypto.randomUUID(),target:{kind:target.kind,id:target.id},reason,delay}:{kind:'RESCHEDULE',id:form.id,delay})}>{form.kind==='CREATE'?'Créer le rappel':'Confirmer le report'}</button></div></fieldset>}
 {rows.length?<div className="os-reminder-list">{rows.slice(0,limit).map(r=><article key={r.id} data-reminder-id={r.id}><div><strong>{r.reason||'Rappel sans motif'}</strong><p>{r.dueDate} · {r.status==='DONE'?'Clôturé':r.status==='CANCELLED'?'Annulé':r.dueDate<today?'En retard':r.dueDate===today?'Aujourd’hui':'À venir'}</p></div>{r.status==='OPEN'&&<div className="os-reminder-actions"><button type="button" disabled={locked||!snapshot?.canSchedule||!!form} onClick={()=>begin({kind:'RESCHEDULE',id:r.id})}>Reporter</button><button type="button" disabled={locked||!!form} onClick={()=>{if(confirm('Clôturer ce rappel ?'))execute({kind:'DONE',id:r.id})}}>Clôturer</button><button type="button" disabled={locked||!!form} onClick={()=>{if(confirm('Annuler ce rappel ?'))execute({kind:'CANCEL',id:r.id})}}>Annuler</button></div>}</article>)}</div>:snapshot?<p className="os-reminder-empty">Aucun rappel pour cette fiche.</p>:<p>Lecture locale…</p>}
 {rows.length>limit&&<button type="button" onClick={()=>setLimit(n=>n+10)}>Afficher les suivants</button>}
 {notice&&<p role="status">{notice}</p>}{error&&<p role="alert" className="os-reminder-warning">{error}</p>}<small>Les rappels sont consultables dans FACTEA. Pas de notification lorsque l’application est fermée.</small></section>
}
