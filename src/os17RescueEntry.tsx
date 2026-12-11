import {createRoot} from 'react-dom/client';
import {useEffect,useRef,useState} from 'react';
import {readOsRescueLab} from './data/osRescueLab.ts';
import {osCompiledRescueTarget,OS_REHEARSAL_RESCUE_MODE,OS_RELEASE_RESCUE_MODE,OS_REHEARSAL_DB} from './data/osQualificationScope.ts';
import {verifiedV16,readOsCopyFile,downloadOsCopy,sameV16} from './data/osCopyUi.ts';
import {decryptOsBackup} from './data/encryptedBackup.ts';
import type {OsBackupWire} from './data/osBackup.ts';
import {LocalFile} from './components/LocalFile.tsx';
import './components/OsEntry.css';
const name=(OS_REHEARSAL_RESCUE_MODE||OS_RELEASE_RESCUE_MODE)?OS_REHEARSAL_DB:'factea-docu-lab-u3c-sc16-os04-app';
function Rescue(){
 const [wire,setWire]=useState<OsBackupWire|null>(null),[file,setFile]=useState<File|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const p=useRef<HTMLInputElement>(null),r=useRef<HTMLInputElement>(null),u=useRef<HTMLInputElement>(null),lock=useRef(false);
 const run=async(fn:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');try{await fn()}catch(e){setError(String(e))}finally{for(const x of [p,r,u])if(x.current)x.current.value='';lock.current=false;setBusy(false)}};
 const inspect=()=>void run(async()=>{setWire(null);setWire(await readOsRescueLab(name))});
 useEffect(inspect,[]);
 const exp=()=>void run(async()=>{const a=p.current?.value??'',b=r.current?.value??'';if(a!==b)throw Error('Phrases secrètes différentes');const w=await readOsRescueLab(name);if(!wire||!sameV16(w,wire))throw Error('Historique modifié : actualisez');downloadOsCopy(await verifiedV16(w,a),'FACTEA-secours-V16.factea');setNotice('Copie de secours V16 vérifiée.')});
 const verify=()=>void run(async()=>{if(!file)throw Error('Fichier requis');const w=await decryptOsBackup(await readOsCopyFile(file),u.current?.value??'');setNotice('Copie V16 authentifiée : '+w.reminders.revision+' événements. Aucune restauration effectuée.')});
 return <main className="os-entry os-rescue"><header className="os-entry-brand"><img src="/factea-mark.svg" alt=""/><div><b>FACTEA OS</b><small>SECOURS · LECTURE SEULE</small></div></header><h1>Récupérer une copie</h1><p className="os-entry-note">{OS_RELEASE_RESCUE_MODE?'Secours DB17.':'Recette DB17.'} Aucun enregistrement ni transfert. Ne supprimez pas votre base.</p><a className="os-entry-btn" href="/">Accéder à FACTEA</a>{OS_RELEASE_RESCUE_MODE&&!wire&&!busy&&<a className="os-entry-btn" href="/secours-v15.html">Secours de l’ancienne version V15</a>}{wire&&<section className="os-entry-panel"><h2>Historique vérifié</h2><div className="os-entry-metrics"><div><b>{wire.core.archive.archives.length}</b><small>PDF archivés</small></div><div><b>{wire.core.simulations.simulations.length}</b><small>Simulations</small></div><div><b>{wire.reminders.revision}</b><small>Événements rappels</small></div></div><h2>Exporter une copie V16</h2><label>Nouvelle phrase secrète<input type="password" ref={p} disabled={busy}/></label><label>Confirmer la phrase secrète<input type="password" ref={r} disabled={busy}/></label><button className="os-entry-btn os-entry-primary" disabled={busy} onClick={exp}>Exporter la copie de secours</button></section>}<section className="os-entry-panel"><h2>Vérifier un fichier existant</h2><LocalFile label="Choisir une copie V16" accept=".factea,application/octet-stream" disabled={busy} onFile={setFile}/>{file&&<><label>Phrase secrète de la copie<input type="password" ref={u} disabled={busy}/></label><button className="os-entry-btn" disabled={busy} onClick={verify}>Vérifier la copie</button></>}</section>{notice&&<p role="status" className="os-entry-success">{notice}</p>}{error&&<p role="alert" className="os-entry-error">{error}</p>}<button className="os-entry-btn" disabled={busy} onClick={inspect}>Actualiser le diagnostic</button></main>
}
const el=document.getElementById('root')!;if(osCompiledRescueTarget(name))createRoot(el).render(<Rescue/>);else el.textContent='Origine FACTEA non autorisée. Aucune donnée ouverte.';
