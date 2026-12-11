import {useState} from 'react';
import type {OsPushController} from './useOsPush.ts';
export function OsPushPanel({push}:{push:OsPushController}){
 const [invite,setInvite]=useState(''),[consent,setConsent]=useState(false);
 const active=push.state==='ON',busy=push.state==='SYNC';
 return <section className="os-push-panel" aria-label="Notifications iPhone">
 <div className="os-push-head"><h2>Notifications iPhone</h2><span data-push-state={push.state}>{active?'Activées':busy?'Synchronisation…':push.state==='PENDING'?'À vérifier':push.state==='UNSUPPORTED'?'Indisponibles':'Désactivées'}</span></div>
 <p>À 9 h (heure du Maroc), une alerte groupée pour les rappels du jour. Aucun nom ni motif transmis. Installez FACTEA sur l’écran d’accueil.</p>
 <p className="os-push-note">Connexion requise. Une modification hors ligne peut rester non synchronisée ; aucune garantie de réception si l’appareil est hors ligne.</p>
 {push.message&&<p role="status">{push.message}</p>}{active&&<p>{push.days} jour(s) programmé(s).</p>}
 {!active&&push.state!=='UNSUPPORTED'&&<><label>Invitation pilote (si premier enrôlement)<input aria-label="Invitation pilote" type="password" autoComplete="off" value={invite} maxLength={43} onChange={e=>setInvite(e.target.value)} disabled={busy}/></label><label className="os-push-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} disabled={busy}/><span>J’autorise l’envoi des dates d’échéance et de la souscription technique pour ces alertes.</span></label><button className="primary" disabled={!consent||!push.canActivate||(!push.hasCredential&&!invite)} onClick={()=>{push.activate(invite);setInvite('');setConsent(false)}}>Activer les notifications</button></>}
 {push.hasCredential&&<div className="os-push-actions"><button disabled={busy} onClick={()=>void push.sync()}>Vérifier la synchronisation</button><button disabled={busy||push.state==='OFF'} onClick={push.disable}>Désactiver les notifications</button></div>}
 </section>
}
