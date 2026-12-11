import {useEffect,useRef,useState} from 'react';
import {readOsAgendaLab} from '../data/archiveRepository.ts';
import {localDate} from '../domain/documents.ts';
import {canOpenAgendaTarget,type AgendaSnapshot,type AgendaItem} from '../domain/osAgenda.ts';
import type {ReminderTarget} from '../domain/osReminderRegistry.ts';
import {money} from './History.tsx';
import './OsAgenda.css';
import {OsPushPanel} from './OsPushPanel.tsx';
import type {OsPushController} from './useOsPush.ts';
function useAgenda(name:string){
 const [data,setData]=useState<AgendaSnapshot|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 const epoch=useRef(0);
 const refresh=async()=>{const n=++epoch.current;setLoading(true);try{const s=await readOsAgendaLab(name,localDate());if(n===epoch.current){setData(s);setError('')}}catch(e){if(n===epoch.current){setData(null);setError(String(e))}}finally{if(n===epoch.current)setLoading(false)}};
 useEffect(()=>{void refresh();const update=()=>{if(document.visibilityState==='visible')void refresh()};const timer=window.setInterval(update,60000);window.addEventListener('focus',update);document.addEventListener('visibilitychange',update);const channels=typeof BroadcastChannel==='undefined'?[]:['factea-os17-reminders:'+name,'factea-r18-modules:'+name].map(n=>new BroadcastChannel(n));for(const c of channels)c.onmessage=update;return()=>{epoch.current++;clearInterval(timer);window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',update);for(const c of channels)c.close()}},[name]);
 return {data,error,loading,refresh};
}
export function OsAgendaPreview({name,onOpen}:{name:string;onOpen:()=>void}){
 const {data,error,loading}=useAgenda(name);
 return <button type="button" className="os-agenda-preview" onClick={onOpen} aria-label="Ouvrir Agenda et rappels"><span><strong>Agenda et rappels</strong><small>{loading?'Actualisation locale…':error?'Échéances à vérifier':data?data.urgent+' échéance(s) aujourd’hui ou en retard · '+data.openReminders+' rappel(s) ouvert(s)':'Indisponible'}</small></span><b aria-hidden="true">›</b></button>
}
const status=(r:AgendaItem)=>r.bucket==='OVERDUE'?'En retard':r.bucket==='TODAY'?'Aujourd’hui':r.bucket==='NEXT_7'?'Sous 7 jours':r.bucket==='NEXT_30'?'Sous 30 jours':r.bucket==='LATER'?'À venir':r.bucket==='UNDATED'?'Sans date':r.bucket==='INVALID_DUE'?'Date à vérifier':r.kind==='REMINDER'&&r.status==='DONE'?'Clôturé':'Annulé';
const dateLabel=(s:string)=>s?s.split('-').reverse().join('/'):'Date non renseignée';
export function OsAgenda({name,onBack,onTarget,onFinance,push}:{name:string;onBack:()=>void;onTarget:(scope:ReminderTarget)=>Promise<void>;onFinance:()=>void;push?:OsPushController}){
 const {data,error,loading,refresh}=useAgenda(name),[filter,setFilter]=useState<'OPEN'|'URGENT'|'ALL'|'CLOSED'>('OPEN'),[type,setType]=useState<'ALL'|'REMINDER'|'INVOICE'>('ALL'),[limit,setLimit]=useState(20),[opening,setOpening]=useState(false),[openError,setOpenError]=useState('');
 const lock=useRef(false);
 const open=async(t:ReminderTarget)=>{if(lock.current)return;lock.current=true;setOpening(true);setOpenError('');try{await onTarget(t)}catch(e){setOpenError(String(e));await refresh()}finally{lock.current=false;setOpening(false)}};
 const items=(data?.items??[]).filter(r=>(type==='ALL'||r.kind===type)&&(filter==='ALL'||filter==='OPEN'&&r.bucket!==null||filter==='URGENT'&&(r.bucket==='OVERDUE'||r.bucket==='TODAY')||filter==='CLOSED'&&r.bucket===null));
 return <div className="os-agenda"><header className="page-heading"><button className="back" aria-label="Retour" disabled={opening} onClick={onBack}>‹</button><div><small>FACTEA · ÉCHÉANCES</small><h1>Agenda et rappels</h1><p>Rappels contextuels et échéances financières locales.</p></div></header>
 <section className="os-agenda-summary" aria-label="Synthèse des échéances"><div><strong data-os-agenda-urgent>{data?.urgent??'—'}</strong><span>Aujourd’hui ou en retard</span></div><div><strong data-os-agenda-open>{data?.openReminders??'—'}</strong><span>Rappels ouverts</span></div></section>
 {push?.enabled?<OsPushPanel push={push}/>:<p className="os-agenda-note">Alertes dans FACTEA uniquement. Aucune notification système ni envoi lorsque l’application est fermée.</p>}
 <div className="os-agenda-filters"><label>Échéances<select aria-label="Filtrer les échéances" value={filter} onChange={e=>{setFilter(e.target.value as typeof filter);setLimit(20)}}><option value="OPEN">À traiter</option><option value="URGENT">Aujourd’hui et retards</option><option value="ALL">Toutes</option><option value="CLOSED">Clôturées ou annulées</option></select></label><label>Type<select aria-label="Filtrer le type" value={type} onChange={e=>{setType(e.target.value as typeof type);setLimit(20)}}><option value="ALL">Tous</option><option value="REMINDER">Rappels</option><option value="INVOICE">Factures</option></select></label><button disabled={loading||opening} onClick={()=>void refresh()}>Actualiser l’agenda</button></div>
 {data?.finance==='INVALID'&&<p role="alert">Échéances financières incohérentes : aucune facture affichée.</p>}{data?.finance==='DISABLED'&&<p className="os-agenda-note">Finance désactivée. Les rappels restent accessibles.</p>}
 {loading&&<p role="status">Actualisation locale…</p>}{error&&<p role="alert">{error}</p>}{openError&&<p role="alert">{openError}</p>}
 {!error&&data&&<><p role="status">{items.length} échéance(s)</p><div className="os-agenda-list">{items.slice(0,limit).map(r=><article key={r.kind+':'+r.id} data-agenda-item={r.id}><header><span className="os-agenda-type">{r.kind==='INVOICE'?'FACTURE':r.target.kind==='CONTACT'?'CONTACT':'DOSSIER'}</span><span className={'os-agenda-state '+(r.bucket==='OVERDUE'||r.bucket==='TODAY'?'urgent':'')}>{status(r)}</span></header><h2>{r.kind==='REMINDER'?r.reason||'Rappel sans motif':r.number}</h2><p>{r.label} · {dateLabel(r.dueDate)}</p>{r.kind==='INVOICE'?<><strong>{money(r.remainingCents/100)} restant</strong><button type="button" disabled={opening||loading} onClick={onFinance}>Ouvrir l’agenda financier</button></>:canOpenAgendaTarget(r)?<><button type="button" disabled={opening||loading} onClick={()=>void open(r.target)}>Ouvrir {r.target.kind==='CONTACT'?'la fiche contact':'le dossier'}</button>{r.availability==='ARCHIVED'&&<small>Dossier archivé · report indisponible</small>}</>:<small>{r.availability==='ORPHAN'?'Fiche absente ou remplacée. Aucun rattachement automatique.':'Réactivez le module pour accéder au dossier.'}</small>}</article>)}</div>{items.length===0&&<p className="os-agenda-note">Aucune échéance dans ce filtre.</p>}{items.length>limit&&<button onClick={()=>setLimit(n=>n+20)}>Afficher les suivantes</button>}</>}
 </div>
}
