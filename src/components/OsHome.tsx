import {useState} from 'react';
import type {ReactNode} from 'react';
import type {OsModule,OsModuleId} from '../domain/osModuleRegistry.ts';
import {defaultOsPreferences,osHomeModules} from '../domain/osPreferences.ts';
import type {OsPreferences} from '../domain/osPreferences.ts';
import {ModuleIcon,NavIcon} from './Dashboard.tsx';
import {money} from './History.tsx';
import './OsHome.css';
import {OS_REHEARSAL_ORIGIN} from '../data/osQualificationScope.ts';
const details:Record<OsModuleId,string>={
 commercial:'Factures, devis, commandes',projects:'Suivi et pièces liées','smart-calculator':'Coûts, marges, scénarios',stock:'Inventaire et mouvements',finance:'Encaissements et échéances',expenses:'Achats et fournisseurs',profitability:'Coûts et marges HT',contracts:'Prestations récurrentes',contacts:'Clients et catalogue',assistant:'Aide métier locale',documents:'Bibliothèque à venir',agenda:'Échéances financières',automations:'Règles à venir'
};
const states={active:'Actif',inactive:'Inactif',unavailable:'Indisponible','coming-soon':'À venir'};
function Icon({id}:{id:OsModuleId}){
 if(id==='commercial'||id==='documents')return <NavIcon name="history"/>;
 if(id==='contacts')return <NavIcon name="memory"/>;
 if(id==='projects'||id==='stock'||id==='finance'||id==='expenses'||id==='assistant')return <ModuleIcon name={id}/>;
 return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{id==='smart-calculator'?<><rect x="5" y="3" width="14" height="18" rx="3"/><path d="M8 7h8M8 11h1m6 0h1m-8 4h1m6 0h1m-8 3h1m6 0h1"/></>:id==='agenda'?<><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h3m3 0h3"/></>:id==='contracts'?<><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h4"/></>:id==='profitability'?<path d="M4 20V4m0 16h16M8 15l4-5 3 3 5-7"/>:<><circle cx="7" cy="7" r="3"/><circle cx="17" cy="17" r="3"/><path d="M10 7h5l2 3m-3 7H9l-2-3"/></>}</svg>;
}
type Props={universalCreate?:boolean;onLibrary?:()=>void;onSearch?:()=>void;agendaPreview?:ReactNode;switcher:ReactNode;company:string;loaded:boolean;remainingTTC:number|null;outstanding:number|null;draftCount:number|null;activityConfigured:boolean;catalogue:readonly OsModule[];preferences:OsPreferences;onPreferences:(v:OsPreferences)=>boolean;onOpen:(id:OsModuleId)=>void;onManage:()=>void;onConfigure:()=>void;onCreate:()=>void;onSettings:()=>void;onDocuments:()=>void};
export function OsHome({universalCreate=false,onLibrary,onSearch,agendaPreview,switcher,company,loaded,remainingTTC,outstanding,draftCount,activityConfigured,catalogue,preferences,onPreferences,onOpen,onManage,onConfigure,onCreate,onSettings,onDocuments}:Props){
 const [editing,setEditing]=useState(false);
 const [settingsOpen,setSettingsOpen]=useState(false);
 const iconHome=import.meta.env.VITE_FACTEA_HOME_V4==='1'&&globalThis.isSecureContext===true&&globalThis.location?.origin===OS_REHEARSAL_ORIGIN;
 const modules=osHomeModules(catalogue,preferences);
 const active=catalogue.filter(m=>m.availability==='active').length;
 const favorites=modules.filter(m=>m.favorite),others=modules.filter(m=>!m.favorite);
 const toggle=(key:'hidden'|'favorites',id:OsModuleId)=>onPreferences({...preferences,[key]:preferences[key].includes(id)?preferences[key].filter(x=>x!==id):[...preferences[key],id]});
 const move=(id:OsModuleId,delta:number)=>{const order=[...preferences.order],i=order.indexOf(id),j=i+delta;if(i<0||j<0||j>=order.length)return;[order[i],order[j]]=[order[j],order[i]];onPreferences({...preferences,order});};
 const tile=(m:OsModule&{favorite:boolean})=><button className="os-tile" key={m.id} data-os-module={m.id} onClick={()=>onOpen(m.id)} aria-label={'Ouvrir '+(m.id==='contacts'?'Répertoire':m.title)}><span className={'os-icon os-icon-'+m.id}><Icon id={m.id}/></span><span className="os-tile-copy"><strong>{m.id==='contacts'?'Répertoire':m.title}</strong><small>{details[m.id]}</small></span><span className="os-chevron" aria-hidden="true">›</span></button>;
 const editor=<section className="os-edit" aria-label="Personnaliser les applications"><p>Masquer une tuile ne désactive pas le module. Les favoris et l’ordre sont propres à cet appareil.</p>{preferences.order.map((id,i)=>{const m=catalogue.find(x=>x.id===id);if(!m||m.scope==='future')return null;return <div className="os-edit-row" key={id}><span><strong>{m.title}</strong><small>{states[m.availability]}</small></span><div className="os-edit-actions"><button aria-label={'Favori '+m.title} aria-pressed={preferences.favorites.includes(id)} onClick={()=>toggle('favorites',id)}>★</button><button aria-label={'Masquer '+m.title} aria-pressed={preferences.hidden.includes(id)} onClick={()=>toggle('hidden',id)}>{preferences.hidden.includes(id)?'Masqué':'Visible'}</button><button aria-label={'Monter '+m.title} disabled={i===0} onClick={()=>move(id,-1)}>↑</button><button aria-label={'Descendre '+m.title} disabled={i===preferences.order.length-1} onClick={()=>move(id,1)}>↓</button></div></div>})}<button className="os-reset" onClick={()=>onPreferences(defaultOsPreferences())}>Réinitialiser l’affichage</button></section>;
 if(iconHome)return <div className="os-home os-home-v4" aria-busy={!loaded}>
  <header className="os-v4-heading"><h1>FACTEA</h1><button type="button" className="os-v4-settings" aria-label="Réglages de l’accueil" aria-expanded={settingsOpen} aria-controls="os-v4-options" onClick={()=>{setSettingsOpen(x=>!x);setEditing(false);}}><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 2h4l.6 2.5 1.8 1 2.4-.8 2 3.5-1.8 1.8v2l1.8 1.8-2 3.5-2.4-.8-1.8 1-.6 2.5h-4l-.6-2.5-1.8-1-2.4.8-2-3.5 1.8-1.8v-2L3.2 8.2l2-3.5 2.4.8 1.8-1L10 2Z"/><circle cx="12" cy="11" r="3"/></svg></button></header>
  {settingsOpen&&<section id="os-v4-options" className="os-v4-options" aria-label="Réglages de l’accueil">
   {switcher}
   <button type="button" disabled={!loaded} aria-expanded={editing} onClick={()=>setEditing(x=>!x)}>{editing?'Terminer':'Organiser les modules'}</button>
   <button type="button" onClick={onManage}>Gérer les activations</button>
   <button type="button" onClick={onSettings}>Réglages de FACTEA</button>
   {!activityConfigured&&<button type="button" disabled={!loaded} onClick={onConfigure}>Configurer mon activité</button>}
   <details><summary>Raccourcis et aperçu</summary><p>{company.trim()||'Votre entreprise'}</p>
    <button type="button" disabled={!loaded} onClick={onCreate}>{universalCreate?'+ Créer':'+ Créer un document'}</button>
    <button type="button" disabled={!loaded} onClick={onDocuments}>Documents commerciaux · {draftCount??'—'} brouillon(s)</button>
    <button type="button" disabled={!loaded} onClick={()=>onOpen('commercial')}>Reste à encaisser TTC · {remainingTTC===null?'—':money(remainingTTC)} · {outstanding??'—'} facture(s)</button>
    {onSearch&&<button type="button" onClick={onSearch}>Rechercher dans FACTEA</button>}
    {onLibrary&&<button type="button" onClick={onLibrary}>Bibliothèque documentaire</button>}
    {agendaPreview}
   </details>
  </section>}
  {!loaded?<p role="status">Chargement de votre espace…</p>:editing?editor:modules.length?<div className="os-v4-grid" aria-label="Applications FACTEA">{[...favorites,...others].map(m=><button type="button" key={m.id} data-os-module={m.id} aria-label={'Ouvrir '+(m.id==='contacts'?'Répertoire':m.title)} onClick={()=>onOpen(m.id)}><span className="os-v4-icon"><Icon id={m.id}/></span><span>{m.id==='contacts'?'Répertoire':m.title}</span></button>)}</div>:<p>Aucune tuile visible. Ouvrez les réglages pour organiser les modules.</p>}
 </div>;
 return <div className="os-home" aria-busy={!loaded}>
  <header className="os-header"><img src="/factea-mark.svg" alt="" width="42" height="42"/><div><strong>FACTEA<span> OS</span></strong><small>ESPACE PROFESSIONNEL</small></div>{switcher}</header>
  <div className="os-layout"><aside className="os-sidebar" aria-label="Espace de travail"><span className="os-overline">ESPACE DE TRAVAIL</span><span className="os-current" aria-current="page"><NavIcon name="home"/>Accueil</span><button onClick={onDocuments} aria-label="Documents commerciaux"><NavIcon name="history"/>Documents</button><button disabled={!loaded} onClick={()=>onOpen('contacts')}><NavIcon name="memory"/>Répertoire</button><button onClick={onManage} aria-label="Gérer mes modules"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>Modules</button><button onClick={onSettings} aria-label="Réglages de l'espace"><NavIcon name="settings"/>Réglages</button><small>Stockage sur cet appareil</small></aside>
  <div className="os-content"><section className="os-welcome"><div><p className="os-company">{company.trim()||'Votre entreprise'}</p><h1>Mon espace de travail</h1></div><div className="os-summary"><strong>{loaded?active:'—'}</strong><span>modules actifs</span></div><div className="os-quick"><button className="os-primary" disabled={!loaded} onClick={onCreate}>{universalCreate?'+ Créer':'+ Créer un document'}</button><button className="os-secondary" onClick={onManage} disabled={!loaded}>Gérer mes modules</button></div></section>
  <div className="os-insights"><button className="os-kpi" disabled={!loaded} onClick={()=>onOpen('commercial')} aria-label="Ouvrir la gestion commerciale, reste à encaisser"><strong>Reste à encaisser TTC</strong><b data-os-receivable>{remainingTTC===null?'—':money(remainingTTC)}</b><small>{outstanding===null?'Situation indisponible':outstanding+(outstanding===1?' facture à encaisser':' factures à encaisser')} · à ce jour</small></button><button className="os-kpi os-drafts" disabled={!loaded} onClick={onDocuments} aria-label="Ouvrir les documents commerciaux"><strong>Brouillons</strong><b data-os-drafts>{draftCount??'—'}</b><small>{draftCount===0?'Aucun à finaliser':'Documents à finaliser'}</small></button></div>
  {onSearch&&<button type="button" className="os-search-entry" onClick={onSearch} aria-label="Ouvrir la recherche universelle"><span>Rechercher dans FACTEA<br/><small>Documents, contacts, dossiers, simulations, rappels</small></span><b aria-hidden="true">›</b></button>}
  {agendaPreview}
  {onLibrary&&<button type="button" className="os-search-entry" onClick={onLibrary} aria-label="Ouvrir la bibliothèque documentaire"><span>Bibliothèque documentaire<br/><small>PDF commerciaux archivés</small></span><b aria-hidden="true">›</b></button>}
  <div className="os-section-head"><div><h2>Mes applications</h2></div><button aria-expanded={editing} onClick={()=>setEditing(x=>!x)} disabled={!loaded}>{editing?'Terminer':'Personnaliser'}</button></div>
  {!loaded?<p role="status">Chargement de votre espace…</p>:editing?editor:<>{favorites.length>0&&<><h3 className="os-subhead">Favoris</h3><div className="os-grid">{favorites.map(tile)}</div></>}{others.length>0&&<>{favorites.length>0&&<h3 className="os-subhead">Autres applications</h3>}<div className="os-grid">{others.map(tile)}</div></>}{!modules.length&&<p>Aucune tuile visible. Personnalisez votre espace ou ouvrez le gestionnaire de modules.</p>}</>}
  {!activityConfigured&&loaded&&<section className="os-activity"><div><strong>Configurez votre activité</strong><p>Des modules adaptés à votre métier.</p></div><button onClick={onConfigure}>Configurer</button></section>}
  <details className="os-catalogue"><summary>Catalogue des modules <span>{catalogue.length}</span></summary><div>{catalogue.map(m=><div className="os-catalogue-row" key={m.id} data-os-catalogue={m.id}><span className={'os-icon os-icon-'+m.id}><Icon id={m.id}/></span><span><strong>{m.title}</strong><small>{m.scope==='partial'?'Fonctions actuelles uniquement':details[m.id]}{m.recommended?' · Recommandé':''}</small></span><span className="os-state" data-state={m.availability}>{states[m.availability]}</span></div>)}</div><button className="os-reset" disabled={!loaded} onClick={onManage}>Modifier les activations</button></details>
  <p className="os-footnote">Données conservées sur cet appareil.</p></div></div></div>;
}
