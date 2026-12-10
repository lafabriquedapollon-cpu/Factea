import {useRef,useState} from 'react';
import type {OsModule,OsModuleId} from '../domain/osModuleRegistry.ts';
import './OsSwitcher.css';
type Props={catalogue:readonly OsModule[];disabled:boolean;onOpen:(id:OsModuleId)=>void;onHome:()=>void};
export function OsSwitcher({catalogue,disabled,onOpen,onHome}:Props){
 const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null);
 const [query,setQuery]=useState('');
 const active=catalogue.filter(m=>m.availability==='active');
 const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr');
 const q=normalize(query.trim()),matches=active.filter(m=>normalize(m.title).includes(q));
 const close=()=>dialog.current?.close();
 return <div className="os-switcher">
 <button ref={trigger} type="button" className="os-switch-trigger" aria-label="Changer d’application" disabled={disabled} onClick={()=>{setQuery('');dialog.current?.showModal()}}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg><span>Applications</span></button>
 <dialog ref={dialog} className="os-switch-dialog" aria-label="Sélecteur d’applications" onClose={()=>trigger.current?.focus()}>
 <header><h2>Changer d’application</h2><button type="button" aria-label="Fermer le sélecteur" onClick={close}>×</button></header>
 <input autoFocus aria-label="Filtrer les applications" placeholder="Nom d’une application" value={query} onChange={e=>setQuery(e.target.value)}/>
 <div className="os-switch-list"><button type="button" onClick={()=>{close();onHome()}}>Accueil FACTEA OS <span aria-hidden="true">›</span></button>
 {matches.map(m=><button type="button" key={m.id} data-os-switch={m.id} onClick={()=>{close();onOpen(m.id)}}>{m.title}<span aria-hidden="true">›</span></button>)}
 {!matches.length&&<p>Aucune application active correspondante.</p>}</div>
 <p className="os-switch-note">Les applications masquées de l’accueil restent accessibles ici. Seuls les modules actifs sont proposés.</p>
 </dialog></div>;
}
