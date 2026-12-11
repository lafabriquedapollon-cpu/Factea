import {useEffect,useRef,useState} from 'react';
import {App} from '../App.tsx';
import {SC_RELEASE_DB,scReleaseTarget} from '../data/simulationReleaseScope.ts';
import {ArchiveLabRepository} from '../data/archiveLabRepository.ts';
import {SimulationLabRepository} from '../data/simulationLabRepository.ts';
import {exportSimulationLab,initializeSimulationLab} from '../data/archiveRepository.ts';
import {decryptSimulationBackup,MAX_ENCRYPTED_BYTES} from '../data/encryptedBackup.ts';
import {ReleaseGate} from './ReleaseGate.tsx';
import {SimulationMigrationGate} from './SimulationMigrationGate.tsx';
import {LocalFile} from './LocalFile.tsx';
import type {SimulationBackupWire} from '../data/simulationBackup.ts';
import './archive-admission.css';
import './OsEntry.css';
const name=SC_RELEASE_DB;
const handoff=import.meta.env.VITE_FACTEA_SC_HANDOFF_OS17==='1';
export function SimulationReleaseGate(){
 const [state,setState]=useState<'checking'|'old'|'absent'|'migrate'|'ready'|'blocked'>('checking'),[error,setError]=useState(''),[file,setFile]=useState<File|null>(null),[copy,setCopy]=useState<SimulationBackupWire|null>(null),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false);
 const pass=useRef<HTMLInputElement>(null),lock=useRef(false),repo=useRef<SimulationLabRepository|null>(null);
 const inspect=async()=>{setError('');setState('checking');try{if(!scReleaseTarget(name)||typeof indexedDB.databases!=='function')throw Error('Origine FACTEA non autorisée');const v=(await indexedDB.databases()).find(x=>x.name===name)?.version;if(v===16){await exportSimulationLab(name);if(handoff){window.location.replace('/');return}repo.current=new SimulationLabRepository(name);setState('ready')}else if(v===15)setState('migrate');else if(v===13||v===14)setState('old');else if(v===undefined)setState('absent');else throw Error('Schéma non reconnu : aucune modification effectuée')}catch(e){setError(String(e));setState('blocked')}};
 useEffect(()=>{void inspect()},[]);
 const run=async(fn:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');try{if(!scReleaseTarget(name))throw Error('Origine non autorisée');await fn()}catch(e){setError(String(e))}finally{if(pass.current)pass.current.value='';setBusy(false);lock.current=false}};
 const decode=()=>void run(async()=>{setCopy(null);setConfirmed(false);if(!file||file.size<=0||file.size>MAX_ENCRYPTED_BYTES)throw Error('Copie hors limites');const secret=pass.current?.value??'';if(pass.current)pass.current.value='';setCopy(await decryptSimulationBackup(new Uint8Array(await file.arrayBuffer()),secret))});
 const restore=()=>void run(async()=>{if(!copy||!confirmed)throw Error('Confirmation requise');await initializeSimulationLab(name,copy);await inspect()});
 if(state==='ready'&&repo.current)return <App labRepository={repo.current}/>;
 if(state==='migrate')return <SimulationMigrationGate name={name} onReady={()=>void inspect()}/>;
 if(state==='old')return <ReleaseGate labRepository={new ArchiveLabRepository(name)}><SimulationMigrationGate name={name} onReady={()=>void inspect()}/></ReleaseGate>;
 return <main className="os-entry os-admission">
 <header className="os-entry-brand"><img src="/factea-mark.svg" alt=""/><div><b>FACTEA OS</b><small>RESTAURATION LOCALE</small></div></header>
 <h1>{state==='absent'?'Récupérer votre historique':'Vérifier votre historique'}</h1>
 <p>Récupérez votre historique FACTEA, même si votre sauvegarde provient d’une ancienne version. Vos données restent sur cet appareil.</p>
 {state==='absent'&&<section className="os-entry-panel">
 {!copy&&<><div className="os-entry-step"><span>1</span><h2>Copie complète V15</h2></div><p>Pour une sauvegarde chiffrée FACTEA récente (.factea).</p>
 <LocalFile label="Choisir une copie V15" accept=".factea,application/octet-stream" disabled={busy} onFile={f=>{setFile(f);setCopy(null);setConfirmed(false);setError('')}}/>
 {file&&<><p className="os-entry-filename">{file.name}</p><div className="os-entry-step"><span>2</span><h2>Authentifier la copie</h2></div><label>Phrase secrète de la copie<input ref={pass} type="password" autoComplete="off" disabled={busy}/></label><button className="os-entry-btn os-entry-primary" disabled={busy} onClick={decode}>Vérifier la copie V15</button></>}</>}
 {copy&&<div className="os-entry-success" role="status"><strong>✓ Copie V15 authentifiée</strong><p className="os-entry-filename">{file?.name}</p><p>PDF archivés : {copy.archive.archives.length} · Simulations : {copy.simulations.simulations.length}</p><p>Aucune restauration effectuée.</p></div>}
 {copy&&<><div className="os-entry-step"><span>3</span><h2>Confirmer la restauration</h2></div><label className="release-confirm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> Je confirme la reprise de cette copie.</label><button className="os-entry-btn os-entry-primary" disabled={busy||!confirmed} onClick={restore}>Récupérer et ouvrir FACTEA</button><button className="os-entry-btn" disabled={busy} onClick={()=>{setCopy(null);setConfirmed(false);setFile(null);setError('')}}>Changer de copie</button></>}
 </section>}
 {state==='absent'&&!copy&&<section className="os-entry-panel"><h2>Ancienne sauvegarde FACTEA</h2><p>Fichier JSON ou ancienne copie chiffrée, y compris les sauvegardes issues de DB13. Les données et compteurs sont vérifiés avant la migration. Les archives et simulations absentes du fichier ne sont pas recréées.</p><button className="os-entry-btn" disabled={busy} onClick={()=>setState('old')}>Importer une ancienne sauvegarde JSON ou chiffrée</button></section>}
 {error&&<p className="os-entry-error" role="alert">{error}</p>}{(state==='checking'||busy)&&<p role="status">Vérification locale…</p>}
 {state!=='absent'&&<button className="os-entry-btn" disabled={busy} onClick={()=>void inspect()}>Réessayer</button>}
 {!copy&&<section className="os-entry-panel"><h2>Vérifier sans restaurer</h2><p>Le secours est en lecture seule. Il ne modifie pas les données du navigateur.</p>{!busy&&<a className="os-entry-btn" href={handoff?"/secours-v15.html":"/secours.html"}>Ouvrir le mode secours</a>}</section>}
 {handoff&&<a className="os-entry-btn" href="/">Retour à FACTEA OS</a>}<p>La facturation reste verrouillée. Ne supprimez pas les données du navigateur.</p>
 </main>
}
