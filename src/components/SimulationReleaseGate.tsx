import {useEffect,useRef,useState} from 'react';
import {App} from '../App.tsx';
import {SC_QA_MODE,SC_RELEASE_DB,scReleaseTarget} from '../data/simulationReleaseScope.ts';
import {ArchiveLabRepository} from '../data/archiveLabRepository.ts';
import {SimulationLabRepository} from '../data/simulationLabRepository.ts';
import {exportSimulationLab,initializeSimulationLab} from '../data/archiveRepository.ts';
import {decryptSimulationBackup,MAX_ENCRYPTED_BYTES} from '../data/encryptedBackup.ts';
import {ReleaseGate} from './ReleaseGate.tsx';
import {SimulationMigrationGate} from './SimulationMigrationGate.tsx';
import {LocalFile} from './LocalFile.tsx';
import type {SimulationBackupWire} from '../data/simulationBackup.ts';
import './archive-admission.css';
const name=SC_RELEASE_DB;
export function SimulationReleaseGate(){
 const [state,setState]=useState<'checking'|'old'|'absent'|'migrate'|'ready'|'blocked'>('checking'),[error,setError]=useState(''),[file,setFile]=useState<File|null>(null),[copy,setCopy]=useState<SimulationBackupWire|null>(null),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false);
 const pass=useRef<HTMLInputElement>(null),lock=useRef(false),repo=useRef<SimulationLabRepository|null>(null);
 const inspect=async()=>{setError('');setState('checking');try{if(!scReleaseTarget(name)||typeof indexedDB.databases!=='function')throw Error('Origine FACTEA non autorisée');const v=(await indexedDB.databases()).find(x=>x.name===name)?.version;if(v===16){await exportSimulationLab(name);repo.current=new SimulationLabRepository(name);setState('ready')}else if(v===15)setState('migrate');else if(v===13||v===14)setState('old');else if(v===undefined)setState('absent');else throw Error('Schéma non reconnu : aucune modification effectuée')}catch(e){setError(String(e));setState('blocked')}};
 useEffect(()=>{void inspect()},[]);
 const run=async(fn:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');try{if(!scReleaseTarget(name))throw Error('Origine non autorisée');await fn()}catch(e){setError(String(e))}finally{if(pass.current)pass.current.value='';setBusy(false);lock.current=false}};
 const decode=()=>void run(async()=>{setCopy(null);setConfirmed(false);if(!file||file.size<=0||file.size>MAX_ENCRYPTED_BYTES)throw Error('Copie hors limites');const secret=pass.current?.value??'';if(pass.current)pass.current.value='';setCopy(await decryptSimulationBackup(new Uint8Array(await file.arrayBuffer()),secret))});
 const restore=()=>void run(async()=>{if(!copy||!confirmed)throw Error('Confirmation requise');await initializeSimulationLab(name,copy);await inspect()});
 if(state==='ready'&&repo.current)return <App labRepository={repo.current}/>;
 if(state==='migrate')return <SimulationMigrationGate name={name} onReady={()=>void inspect()}/>;
 if(state==='old')return <ReleaseGate labRepository={new ArchiveLabRepository(name)}><SimulationMigrationGate name={name} onReady={()=>void inspect()}/></ReleaseGate>;
 return <main className="app-shell release-gate archive-admission"><h1>{state==='absent'?'Récupérer votre historique':'Vérifier votre historique'}</h1>{SC_QA_MODE&&<p role="note"><strong>RECETTE PRIVÉE — données fictives uniquement. Ne pas importer une sauvegarde réelle.</strong></p>}<p>La facturation reste verrouillée. Ne supprimez pas les données du navigateur.</p>{state==='absent'&&<><p>Importez une copie chiffrée V15 complète, ou utilisez la reprise des anciennes sauvegardes.</p><LocalFile label="Choisir une copie V15" accept=".factea,application/octet-stream" disabled={busy} onFile={f=>{setFile(f);setCopy(null);setConfirmed(false)}}/>{file&&<><label>Phrase secrète de la copie<input ref={pass} type="password" autoComplete="off" disabled={busy}/></label><button className="wide" disabled={busy} onClick={decode}>Vérifier la copie V15</button></>}{copy&&<><p>PDF archivés : {copy.archive.archives.length} · Simulations : {copy.simulations.simulations.length}</p><label className="release-confirm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> Je confirme la reprise de cette copie.</label><button className="wide primary" disabled={busy||!confirmed} onClick={restore}>Récupérer et ouvrir FACTEA</button></>}{!SC_QA_MODE&&<button className="wide" disabled={busy} onClick={()=>setState('old')}>Reprendre une sauvegarde antérieure</button>}</>}{error&&<p role="alert">{error}</p>}{state==='checking'&&<p role="status">Vérification locale…</p>}<button className="wide" disabled={busy} onClick={()=>void inspect()}>Réessayer</button><p><a href="/secours.html">Ouvrir le secours en lecture seule (DB16)</a></p></main>
}
