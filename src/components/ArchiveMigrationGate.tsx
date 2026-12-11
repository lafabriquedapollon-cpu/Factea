import {archiveReleaseTarget} from '../data/archiveCandidate.ts';
import {useEffect,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {inspectArchiveReleaseLab,encryptVerifiedArchiveReleaseBackup} from '../data/archiveReleaseLab.ts';
import type {ArchiveReleaseState} from '../data/archiveReleaseLab.ts';
import {executeReviewedArchiveMigrationLab,reviewArchiveMigrationLab} from '../data/archiveRepository.ts';
import {parseDocumentVersionBackup} from '../data/documentVersionBackup.ts';
import {MAX_ENCRYPTED_BYTES,inspectEncryptedEnvelope} from '../data/encryptedBackup.ts';
import {backupSummary} from '../data/release.ts';
import {BackupBusinessSummary} from './BackupBusinessSummary.tsx';
import {LocalFile} from './LocalFile.tsx';
import './archive-admission.css';

/** Candidate startup gate, reached only by an explicitly supplied archive lab repository. */
export function ArchiveMigrationGate({name,children,absent}:{name:string;children:ReactNode;absent:ReactNode}){
 const [state,setState]=useState<ArchiveReleaseState|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[file,setFile]=useState<File|null>(null),[confirmed,setConfirmed]=useState(false);
 const secret=useRef<HTMLInputElement>(null),repeat=useRef<HTMLInputElement>(null),unlock=useRef<HTMLInputElement>(null),lock=useRef(false);
 const clear=()=>{for(const ref of [secret,repeat,unlock])if(ref.current)ref.current.value=''};
 const reset=()=>{setFile(null);setConfirmed(false);setNotice('');clear()};
 const run=async(fn:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await fn()}catch(e){setError(e instanceof Error?e.message:String(e))}finally{clear();lock.current=false;setBusy(false)}};
 const inspect=()=>run(async()=>{reset();setState(null);setState(await inspectArchiveReleaseLab(name))});
 useEffect(()=>{void inspect()},[name]);
 if(state?.kind==='ready')return <>{children}</>;
 if(state?.kind==='absent')return <>{absent}</>;
 const review=state?.kind==='migration'?state.review:null;
 const parsed=review?parseDocumentVersionBackup(review.backup):null,summary=parsed?backupSummary(parsed.base):null;
 const createCopy=()=>run(async()=>{
  if(!review)throw Error('Revue absente');
  const pass=secret.current?.value??'',confirm=repeat.current?.value??'';clear();
  if(pass!==confirm)throw Error('Les phrases secrètes ne correspondent pas.');
  const fresh=await reviewArchiveMigrationLab(name);
  if(fresh.version!==review.version||fresh.token!==review.token){reset();setState({kind:'migration',review:fresh});throw Error('Historique modifié : vérifiez la nouvelle revue et exportez une nouvelle copie.')}
  const bytes=await encryptVerifiedArchiveReleaseBackup(review.backup,pass);
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'})),a=document.createElement('a');
  const filename='FACTEA-avant-migration-DB'+review.version+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+crypto.randomUUID().slice(0,8)+'.factea';
  a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  setNotice('Copie chiffrée vérifiée. Conservez-la séparément, puis sélectionnez exactement ce fichier : '+filename);
 });
 const choose=(f:File)=>run(async()=>{setFile(null);setConfirmed(false);if(f.size<=0||f.size>MAX_ENCRYPTED_BYTES)throw Error('Fichier chiffré hors limites.');inspectEncryptedEnvelope(new Uint8Array(await f.arrayBuffer()));setFile(f)});
 const migrate=()=>run(async()=>{
  if(!review||!file||!confirmed)throw Error('Copie et confirmation requises');
  const pass=unlock.current?.value??'';clear();setConfirmed(false);setNotice('');
  try{
   await executeReviewedArchiveMigrationLab(name,review,new Uint8Array(await file.arrayBuffer()),pass);
   const result=await inspectArchiveReleaseLab(name);
   if(result.kind!=='ready')throw Error('Migration non vérifiée');
   reset();setState(result);
  }catch(e){setFile(null);throw e}
 });
 return <main className="app-shell release-gate archive-admission archive-migration-gate"><div className="dev-tag">{archiveReleaseTarget(name)?'FACTEA · MIGRATION SÉCURISÉE':'FACTEA · MIGRATION ISOLÉE'}</div><header className="page-heading"><img className="emerald-mark signature-mark" src="/factea-mark.svg" alt="" aria-hidden="true"/><div><small>MISE À JOUR</small><h1>Sécuriser votre historique</h1></div></header><section className="panel">
  <p className="archive-admission-warning">Facturation verrouillée jusqu’à validation de la migration. Ne videz pas les données du navigateur.</p>
  {!review&&<p role="status">{busy?'Vérification de la base locale…':'Migration non disponible.'}</p>}
  {review&&parsed&&summary&&<>
   <div className="archive-admission-review"><p><strong>DB{review.version} → DB15 · {summary.documents} document{summary.documents===1?'':'s'} · {summary.clients} client{summary.clients===1?'':'s'} · {summary.catalog} article{summary.catalog===1?'':'s'}</strong></p><p className="archive-admission-counters">{summary.counters}</p>
   {review.version===14&&<p>Migration précédente interrompue. Une nouvelle copie V13 est nécessaire pour reprendre.</p>}
   <BackupBusinessSummary backup={parsed.base} versionLabel={'Historique vérifié · DB'+review.version}/></div>
   <div className="archive-admission-step"><h2>1. Conserver une copie chiffrée</h2><p>Fermez les autres sessions FACTEA. Enregistrez le fichier hors de l’application.</p><div className="archive-admission-fields">
   <label>Nouvelle phrase secrète<input ref={secret} type="password" autoComplete="new-password" maxLength={1024} disabled={busy}/></label>
   <label>Confirmer la phrase secrète<input ref={repeat} type="password" autoComplete="new-password" maxLength={1024} disabled={busy}/></label>
   </div><button className={file||notice?'wide':'primary wide'} disabled={busy} onClick={()=>void createCopy()}>Exporter la copie chiffrée</button>
   {notice&&<p className="archive-admission-success" role="status">{notice}</p>}</div>
   <div className="archive-admission-step"><h2>2. Relire et confirmer</h2>
   <LocalFile label="Sélectionner la copie enregistrée" accept=".factea,application/octet-stream" disabled={busy} action="Choisir un fichier .factea" onFile={f=>void choose(f)}/>
   {file&&<><p className="backup-source">{file.name}</p><label>Phrase secrète de la copie<input ref={unlock} type="password" autoComplete="off" maxLength={1024} disabled={busy}/></label></>}
   <label className="release-confirm"><input type="checkbox" disabled={busy||!file} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>J’ai conservé la copie, fermé les autres sessions et vérifié les compteurs.</span></label>
   <button className="primary wide" disabled={busy||!file||!confirmed} onClick={()=>void migrate()}>Vérifier et migrer</button></div>
  </>}
  {error&&<p role="alert" className="settings-warning">{error}</p>}
  <button className="wide archive-admission-refresh" disabled={busy} onClick={()=>void inspect()}>Actualiser la revue</button>
  {busy&&<p role="status">Vérification en cours…</p>}
 </section></main>
}
