// Independent reader artifact: no App, writer repository or mutation API.
import {createRoot} from 'react-dom/client';
import './components/OsEntry.css';
import {LocalFile} from './components/LocalFile.tsx';
import {useEffect,useRef,useState} from 'react';
import {inspectSimulationRescue,exportEncryptedSimulationRescue,verifyEncryptedSimulationRescue} from './data/simulationRescue.ts';
import {MAX_ENCRYPTED_BYTES} from './data/encryptedBackup.ts';
export {inspectSimulationRescue,exportEncryptedSimulationRescue,verifyEncryptedSimulationRescue};
type Summary=Awaited<ReturnType<typeof inspectSimulationRescue>>;
function Rescue({name}:{name:string}){
 const [summary,setSummary]=useState<Summary|null>(null),[file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const secret=useRef<HTMLInputElement>(null),repeat=useRef<HTMLInputElement>(null),unlock=useRef<HTMLInputElement>(null),lock=useRef(false);
 const clear=()=>{for(const x of [secret,repeat,unlock])if(x.current)x.current.value=''};
 const run=async(fn:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');try{await fn()}catch(e){setError(String(e))}finally{clear();lock.current=false;setBusy(false)}};
 const inspect=()=>void run(async()=>{setSummary(null);setSummary(await inspectSimulationRescue(name))});
 useEffect(inspect,[name]);
 const exportCopy=()=>void run(async()=>{if(!summary)throw Error('Inspection requise');const a=secret.current?.value??'',b=repeat.current?.value??'';clear();if(a!==b)throw Error('Phrases secrètes différentes');const copy=await exportEncryptedSimulationRescue(name,a),verified=await verifyEncryptedSimulationRescue(copy.bytes,a);if(copy.summary.contentSha256!==summary.contentSha256||verified.contentSha256!==copy.summary.contentSha256)throw Error('Données modifiées : actualisez la revue');const url=URL.createObjectURL(new Blob([copy.bytes],{type:'application/octet-stream'})),link=document.createElement('a');link.href=url;link.download='FACTEA-secours-V15.factea';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setNotice('Copie de secours V15 vérifiée. Conservez le fichier séparément.');});
 const verify=()=>void run(async()=>{if(!file||file.size<=0||file.size>MAX_ENCRYPTED_BYTES)throw Error('Fichier hors limites');const pass=unlock.current?.value??'',result=await verifyEncryptedSimulationRescue(new Uint8Array(await file.arrayBuffer()),pass);setNotice('Copie V15 authentifiée : '+result.simulations+' simulation(s), '+result.archives+' PDF archivé(s). Aucune restauration effectuée.');});
 return <main className="os-entry os-rescue">
 <header className="os-entry-brand"><img src="/factea-mark.svg" alt=""/><div><b>FACTEA OS</b><small>SECOURS · LECTURE SEULE</small></div></header>
 <h1>Récupérer une copie</h1>
 <p>Vérifiez ou exportez une sauvegarde sans modifier l’historique local.</p>
 {!busy&&!notice.startsWith('Copie V15 authentifiée :')&&<a className="os-entry-btn" href="/">Accéder à FACTEA</a>}
 <p className="os-entry-note"><strong>Lecture seule.</strong> Aucun enregistrement ni transfert de données. Ne supprimez pas la base du navigateur.</p>
 {summary&&<section className="os-entry-panel"><h2>Historique vérifié</h2><div className="os-entry-metrics"><div><b>{summary.archives}</b><small>PDF archivés</small></div><div><b>{summary.simulations}</b><small>Simulations</small></div><div><b>{summary.validatedVersions}</b><small>Versions validées</small></div></div><h2>Exporter une copie chiffrée V15</h2><label>Nouvelle phrase secrète<input ref={secret} type="password" autoComplete="new-password" disabled={busy}/></label><label>Confirmer la phrase secrète<input ref={repeat} type="password" autoComplete="new-password" disabled={busy}/></label><button className="os-entry-btn os-entry-primary" disabled={busy} onClick={exportCopy}>Exporter la copie de secours</button></section>}
 <section className="os-entry-panel"><h2>Vérifier un fichier existant</h2><LocalFile label="Choisir une copie V15" accept=".factea,application/octet-stream" disabled={busy} onFile={f=>{setFile(f);setNotice('');setError('')}}/>{file&&<><p className="os-entry-filename">{file.name}</p><label>Phrase secrète de la copie<input type="password" ref={unlock} autoComplete="off" disabled={busy}/></label><button className="os-entry-btn os-entry-primary" disabled={busy} onClick={verify}>Vérifier la copie</button></>}</section>
 {notice&&<div className="os-entry-success" role="status"><strong>✓ Vérification réussie</strong><p>{notice}</p>{!busy&&notice.startsWith('Copie V15 authentifiée :')&&<a className="os-entry-btn os-entry-primary" href="/">Accéder à FACTEA pour restaurer</a>}</div>}
 {error&&<p className="os-entry-error" role="alert">{error}</p>}{busy&&<p role="status">Vérification locale…</p>}
 <button className="os-entry-btn" disabled={busy} onClick={inspect}>Actualiser le diagnostic</button>
 </main>
}
export function mountRescue(container:HTMLElement,name:string){createRoot(container).render(<Rescue name={name}/>);}
