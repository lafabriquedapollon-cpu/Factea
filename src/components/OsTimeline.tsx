import {useEffect,useRef,useState} from 'react';
import {readOsTimelineLab} from '../data/archiveRepository.ts';
import {osCompiledTarget} from '../data/osQualificationScope.ts';
import type {ReminderTarget} from '../domain/osReminderRegistry.ts';
import type {TimelineKind,TimelineRow} from '../domain/osTimeline.ts';
import './OsTimeline.css';
export function OsTimeline({name,target,disabled=false}:{name:string;target:ReminderTarget;disabled?:boolean}){
 const [opened,setOpened]=useState(false),[rows,setRows]=useState<TimelineRow[]|null>(null),[filter,setFilter]=useState<TimelineKind|'ALL'>('ALL'),[error,setError]=useState(''),[loading,setLoading]=useState(false),[limit,setLimit]=useState(15);
 const epoch=useRef(0);
 const refresh=async()=>{const n=++epoch.current;setLoading(true);setError('');try{const next=await readOsTimelineLab(name,target);if(n===epoch.current)setRows(next)}catch(e){if(n===epoch.current){setRows(null);setError(String(e))}}finally{if(n===epoch.current)setLoading(false)}};
 useEffect(()=>{if(!opened)return;void refresh();const channel=typeof BroadcastChannel==='undefined'?null:new BroadcastChannel('factea-os17-reminders:'+name);if(channel)channel.onmessage=()=>void refresh();return()=>{epoch.current++;channel?.close()}},[opened,name,target.kind,target.id,target.createdAt]);
 const items=(rows??[]).filter(r=>filter==='ALL'||r.kind===filter);
 if(!osCompiledTarget(name))return null;
 return <section className="os-timeline" aria-label="Chronologie de la fiche"><button type="button" className="os-timeline-toggle" aria-expanded={opened} disabled={disabled} onClick={()=>setOpened(o=>!o)}><span>Chronologie de la fiche</span><b aria-hidden="true">{opened?'−':'+'}</b></button>{opened&&<><p className="os-timeline-note">Historique des événements enregistrés et des documents actuellement liés. Les anciens rattachements ne sont pas reconstitués.</p><div className="os-timeline-tools"><label>Type d’événement<select aria-label="Type d’événement" value={filter} onChange={e=>{setFilter(e.target.value as TimelineKind|'ALL');setLimit(15)}}><option value="ALL">Tous</option><option value="FICHE">Fiche</option><option value="DOCUMENT">Documents et paiements</option><option value="PDF">Archives PDF</option><option value="RAPPEL">Rappels</option></select></label><button type="button" disabled={disabled||loading} onClick={()=>void refresh()}>Actualiser la chronologie</button></div>{loading&&<p role="status">Lecture locale…</p>}{error&&<p role="alert">{error}</p>}{!loading&&rows&&<><p role="status">{items.length} événement(s)</p><ol>{items.slice(0,limit).map(r=><li key={r.id} data-os-timeline-kind={r.kind}><time dateTime={r.at}>{new Date(r.at).toLocaleString('fr-FR')}</time><strong>{r.title}</strong><span>{r.detail}</span></li>)}</ol>{items.length===0&&<p>Aucun événement dans ce filtre.</p>}{items.length>limit&&<button type="button" onClick={()=>setLimit(n=>n+15)}>Afficher les suivants</button>}</>}</>}</section>
}
