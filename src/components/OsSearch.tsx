import {useEffect,useRef,useState,useMemo} from 'react';
import {readOsSearchLab} from '../data/archiveRepository.ts';
import {searchOsRows,type SearchKind,type SearchRow} from '../domain/osSearch.ts';
import './OsSearch.css';
const labels:Record<SearchKind,string>={DOCUMENT:'Document',CONTACT:'Contact',PROJECT:'Dossier',SIMULATION:'Simulation',REMINDER:'Rappel'};
export function OsSearch({name,onBack,onOpen}:{name:string;onBack:()=>void;onOpen:(row:SearchRow)=>Promise<void>}){
 const [query,setQuery]=useState(''),[kind,setKind]=useState<SearchKind|'ALL'>('ALL'),[rows,setRows]=useState<SearchRow[]|null>(null),[busy,setBusy]=useState(true),[opening,setOpening]=useState(false),[error,setError]=useState(''),[limit,setLimit]=useState(20);
 const epoch=useRef(0),lock=useRef(false);
 const refresh=async()=>{const ticket=++epoch.current;setBusy(true);setError('');try{const next=await readOsSearchLab(name);if(ticket===epoch.current)setRows(next)}catch(e){if(ticket===epoch.current){setRows(null);setError(String(e))}}finally{if(ticket===epoch.current)setBusy(false)}};
 useEffect(()=>{void refresh();return()=>{epoch.current++}},[name]);
 const result=useMemo(()=>rows?searchOsRows(rows,query,kind):[],[rows,query,kind]);
 const open=async(row:SearchRow)=>{if(lock.current||busy)return;lock.current=true;setOpening(true);setError('');try{await onOpen(row)}catch(e){setError(String(e))}finally{lock.current=false;setOpening(false)}};
 return <div className="os-search"><header className="page-heading"><button className="back" aria-label="Retour" disabled={opening} onClick={onBack}>‹</button><div><small>FACTEA · RECHERCHE LOCALE</small><h1>Recherche universelle</h1><p>Documents, contacts, dossiers, simulations et rappels.</p></div></header>
 <section className="os-search-controls"><label>Rechercher dans FACTEA<input type="search" aria-label="Rechercher dans FACTEA" placeholder="Nom, numéro, objet, motif…" maxLength={160} value={query} onChange={e=>{setQuery(e.target.value);setLimit(20)}} disabled={opening}/></label><label>Type de résultat<select aria-label="Type de résultat" value={kind} disabled={opening} onChange={e=>{setKind(e.target.value as SearchKind|'ALL');setLimit(20)}}><option value="ALL">Tous</option>{Object.entries(labels).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label><button type="button" disabled={busy||opening} onClick={()=>void refresh()}>Actualiser la recherche</button></section>
 {busy&&<p role="status">Lecture locale…</p>}{error&&<p role="alert">{error}</p>}{!busy&&rows&&<><p role="status">{query.trim()?result.length+' résultat(s)':'Saisissez un terme pour rechercher.'}</p><div className="os-search-list">{result.slice(0,limit).map(r=><article key={r.kind+':'+r.id} data-os-search-kind={r.kind} data-os-search-id={r.id}><small>{labels[r.kind]}</small><h2>{r.title}</h2><p>{r.detail}</p><button type="button" disabled={opening||!r.available} onClick={()=>void open(r)}>{r.available?'Ouvrir le résultat':'Fiche indisponible'}</button></article>)}</div>{result.length>limit&&<button onClick={()=>setLimit(n=>n+20)}>Afficher les suivants</button>}{query.trim()&&result.length===0&&<p>Aucun résultat correspondant.</p>}</>}
 <small>Recherche sur les données locales enregistrées. Aucun contenu envoyé à un service externe.</small></div>
}
