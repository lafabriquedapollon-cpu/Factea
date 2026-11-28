import {useEffect,useRef,useState} from 'react';
import {localDate} from '../domain/documents.ts';
import {reviewReminder,reminderLink} from '../domain/reminders.ts';
import type {ReminderData,ReminderReview,ReminderChannel} from '../domain/reminders.ts';
import {money} from './History.tsx';
type Ready=Extract<ReminderReview,{ok:true}>;
export function Reminder({id,load,onClose}:{id:string;load:()=>Promise<ReminderData>;onClose:()=>void}){
 const [review,setReview]=useState<ReminderReview|null>(null),[channel,setChannel]=useState<ReminderChannel>('whatsapp'),[message,setMessage]=useState(''),[confirmed,setConfirmed]=useState(false),[href,setHref]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(true);
 const alive=useRef(false),lock=useRef(false);
 const show=(r:ReminderReview)=>{setReview(r);setHref('');setConfirmed(false);if(r.ok){setMessage(r.message);setChannel(r.phone?'whatsapp':'email')}else setMessage('')};
 useEffect(()=>{alive.current=true;load().then(d=>{if(alive.current)show(reviewReminder(d,id,localDate()))}).catch(()=>{if(alive.current)setError('Impossible de relire les données locales.')}).finally(()=>{if(alive.current)setBusy(false)});return()=>{alive.current=false}},[id,load]);
 const invalidate=()=>{setHref('');setConfirmed(false)};
 const verify=async()=>{if(!review?.ok||!confirmed||busy||lock.current)return;lock.current=true;setBusy(true);setError('');setHref('');try{
  const fresh=reviewReminder(await load(),id,localDate());if(!alive.current)return;
  if(!fresh.ok||fresh.key!==review.key){show(fresh);setError('Les données ont changé. Relisez les informations avant de confirmer.');return}
  setHref(reminderLink(fresh,channel,message));
 }catch(e){if(alive.current)setError(e instanceof Error?e.message:String(e))}finally{lock.current=false;if(alive.current)setBusy(false)}};
 const ready=review?.ok?review as Ready:null;
 return <div className="treasury reminder"><header className="page-heading"><button type="button" className="back" aria-label="Retour" onClick={onClose}>‹</button><div><small>FACTEA SIGNATURE</small><h1>Préparer une relance</h1><p>Vérification locale · aucun envoi automatique</p></div></header>
 {busy&&!review&&<p role="status">Vérification des données…</p>}{error&&<p className="treasury-warning" role="alert">{error}</p>}{review&&!review.ok&&<section className="treasury-warning" role="status"><h2>Relance indisponible</h2><p>{review.reason}</p></section>}
 {ready&&<><section className="treasury-balance"><small>{ready.number} · {ready.invoiceClient}</small><strong data-reminder-amount>{money(ready.remainingCents/100)}</strong><p>Échéance : {ready.dueDate.split('-').reverse().join('/')} · solde à la date du {ready.today.split('-').reverse().join('/')}</p></section>
 <section className="treasury-card"><h2>Destinataire</h2><p>{ready.contactName} · fiche client associée à la facture</p><label>Canal<select aria-label="Canal de relance" value={channel} disabled={busy} onChange={e=>{setChannel(e.target.value as ReminderChannel);invalidate()}}><option value="whatsapp" disabled={!ready.phone}>WhatsApp{!ready.phone?' (indisponible)':''}</option><option value="email" disabled={!ready.email}>E-mail{!ready.email?' (indisponible)':''}</option></select></label><p className="reminder-recipient" data-reminder-recipient>{channel==='whatsapp'?'+'+ready.phone:ready.email}</p>{channel==='email'&&<p>Objet : {ready.subject}</p>}</section>
 <section className="treasury-card"><h2>Message à relire</h2><label className="reminder-text-label">Message de relance<textarea aria-label="Message de relance" rows={9} maxLength={1500} value={message} disabled={busy} onChange={e=>{setMessage(e.target.value);invalidate()}}/></label><p>{message.length}/1500 caractères. Vérifiez les règlements réels et le destinataire avant de poursuivre.</p><label className="reminder-check"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>{setConfirmed(e.target.checked);setHref('')}}/><span>Je confirme le destinataire, le montant et le message.</span></label><button className="primary wide treasury-main" disabled={busy||!confirmed||!message.trim()} onClick={()=>void verify()}>Vérifier et préparer le lien</button>
 {href&&<div className="reminder-handoff"><p role="status">Données revérifiées. Le prochain clic ouvre votre application de messagerie avec ce brouillon ; vous devrez l’envoyer vous-même.</p><a className="reminder-link" href={href} target={channel==='whatsapp'?'_blank':undefined} rel="noopener noreferrer" onClick={()=>{setHref('');setConfirmed(false)}}>{channel==='whatsapp'?'Ouvrir WhatsApp':'Ouvrir le brouillon e-mail'}</a></div>}</section></>}
 <button type="button" className="wide treasury-main" onClick={onClose}>Retour aux échéances</button></div>
}
