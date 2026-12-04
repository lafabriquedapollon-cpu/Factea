import {documentVersionBackupWire,parseDocumentVersionBackup} from '../data/documentVersionBackup.ts';
import type {UnifiedDocumentBackup} from '../data/documentVersionBackup.ts';
import type {DocumentVersionLabRepository} from '../data/documentVersionRepository.ts';
import {initializeDocumentVersionLab,documentVersionLabReady} from '../data/release.ts';
import {readBackupJson} from '../data/backupFile.ts';
import {BackupBusinessSummary} from './BackupBusinessSummary.tsx';
import {EncryptedBackupInput} from './EncryptedBackupInput.tsx';
import{LocalFile}from'./LocalFile.tsx';

import{useEffect,useState}from'react';
import type{ReactNode}from'react';
import{readLegacyBackup,LegacyAbsent}from'../data/legacy.ts';
import{parseBackup}from'../data/backup.ts';
import type{Backup}from'../data/backup.ts';
import{releaseReady,initializeRelease,backupSummary}from'../data/release.ts';
import{DOCUMENT_TYPES}from'../domain/types.ts';
export function ReleaseGate({children,labRepository}:{children:ReactNode;labRepository?:DocumentVersionLabRepository}){
 const[stage,setStage]=useState<'checking'|'legacy'|'absent'|'blocked'|'ready'>('checking');
 const[backup,setBackup]=useState<Backup|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[confirmed,setConfirmed]=useState(false);
 const[manualCounters,setManualCounters]=useState(false);
 const [unified,setUnified]=useState<UnifiedDocumentBackup|null>(null);
 const inspect=async()=>{
  setStage('checking');setError('');setBackup(null);setUnified(null);setConfirmed(false);setManualCounters(false);
  try{
   if(labRepository){setStage(await documentVersionLabReady(labRepository)?'ready':'absent');return}
   if(await releaseReady()){setStage('ready');return}
   try{setBackup(await readLegacyBackup());setStage('legacy')}
   catch(e){if(e instanceof LegacyAbsent)setStage('absent');else throw e}
  }catch(e){setStage('blocked');setError(String(e))}
 };
 useEffect(()=>{void inspect()},[]);
 const choose=async(f:File|undefined)=>{if(busy)return;setBackup(null);setUnified(null);setError('');setConfirmed(false);setManualCounters(false);if(!f)return;setBusy(true);try{const raw=await readBackupJson(f);if(labRepository){const parsed=parseDocumentVersionBackup(raw);const baseRaw=(raw as {version?:unknown;base?:unknown}).version===13?(raw as {base?:unknown}).base:raw;if(!Array.isArray((baseRaw as {counters?:unknown})?.counters))throw Error('Copie sans compteurs explicites : reprise documentaire refusée.');setUnified(parsed);setBackup(parsed.base);return}const parsed=parseBackup(raw);const hasCounters=Array.isArray((raw as {counters?:unknown}).counters);if(!hasCounters){for(const t of DOCUMENT_TYPES){const key=t+':'+parsed.company.numberingBaseline.year;parsed.company.numberingBaseline.lastUsed[t]=Math.max(parsed.company.numberingBaseline.lastUsed[t],parsed.counters.find(c=>c.key===key)?.last??0)}}setBackup(parsed);setManualCounters(!hasCounters);}catch(e){setError(String(e))}finally{setBusy(false)}};
 const restore=async()=>{
  if(!backup||!confirmed||busy)return;setBusy(true);setError('');
  try{
   // Re-read live legacy immediately before migration; stale previews never silently win.
   let b=backup;
   if(stage==='legacy'){const live=await readLegacyBackup();const a=JSON.stringify({...backup,exportedAt:''}),z=JSON.stringify({...live,exportedAt:''});if(a!==z){setBackup(live);setConfirmed(false);throw Error('Historique modifié depuis la lecture. Vérifiez les nouveaux compteurs puis confirmez de nouveau.')}b=live}
   if(labRepository){if(!unified)throw Error('Copie documentaire non vérifiée');await initializeDocumentVersionLab(documentVersionBackupWire(unified.base,unified.versions),labRepository);if(!await documentVersionLabReady(labRepository))throw Error('Reprise non confirmée')}else{await initializeRelease(b);if(!await releaseReady())throw Error('Reprise non confirmée')}setStage('ready')
  }catch(e){setError(String(e))}finally{setBusy(false)}
 };
 if(stage==='ready')return <>{children}</>;
 const summary=backup&&backupSummary(backup);
 return <main className="app-shell release-gate"><div className="dev-tag">{labRepository?'FACTEA · REPRISE V13 ISOLÉE':'FACTEA · REPRISE SÉCURISÉE'}</div><header className="page-heading"><img className="emerald-mark signature-mark" src="/factea-mark.svg" alt="" aria-hidden="true"/><div><small>MISE À JOUR</small><h1>Récupérer votre historique</h1></div></header><section className="panel">
 <p>La facturation reste verrouillée tant que l’historique et les compteurs ne sont pas repris. L’ancienne base reste intacte.</p>
 {stage==='checking'&&<p role="status">Vérification de l’historique local…</p>}
 {stage==='blocked'&&<><p>Impossible de lire l’ancienne base. Ne créez aucun nouveau document. Fermez les autres onglets FACTEA et réessayez.</p><button className="wide" onClick={()=>void inspect()}>Réessayer</button></>}
 {stage==='legacy'&&<p>Ancienne base détectée. La reprise utilise ses données et ses compteurs réels, et non une sauvegarde éventuellement plus ancienne.</p>}
 {stage==='absent'&&<><p>{labRepository?'Base documentaire isolée non initialisée. Importez une copie V13 ou une copie antérieure avec compteurs complets.':'Aucune ancienne base détectée sur cet appareil. Importez votre sauvegarde la plus récente, chiffrée ou JSON.'}</p><LocalFile label="Choisir une sauvegarde JSON" accept=".json,application/json" disabled={busy} action="Choisir un fichier JSON" onFile={f=>void choose(f)}/><EncryptedBackupInput disabled={busy} onBusy={setBusy} onStart={()=>{setBackup(null);setUnified(null);setError('');setConfirmed(false);setManualCounters(false)}} onError={setError} onDecoded={b=>{setBackup(b);setConfirmed(false);setManualCounters(false)}} onUnifiedDecoded={labRepository?(b)=>{setUnified(b);setBackup(b.base);setConfirmed(false);setManualCounters(false)}:undefined}/></>}
 {summary&&<><p><strong>{summary.documents} documents · {summary.clients} clients · {summary.catalog} articles</strong></p><p>{summary.counters}</p>{backup?.ledger?<p>Registre de dépenses · {backup.ledger.expenses.length} dépense(s) · {backup.ledger.suppliers.length} fournisseur(s).</p>:<p>Cette copie ne contient pas de registre de dépenses.</p>}{unified&&<p>Versions documentaires : {[...unified.versions.native,...unified.versions.continuations].reduce((n,c)=>n+c.entries.length,0)}. Les documents historiques sans versions natives restent historiques.</p>}{backup&&<BackupBusinessSummary backup={backup} versionLabel={unified?'Copie documentaire · socle V'+backup.version:undefined}/>}
 {stage==='absent'&&manualCounters&&backup&&<><p>Cette ancienne sauvegarde ne contient pas les compteurs complets. Vérifiez les derniers numéros réservés avec l’ancienne application avant de continuer.</p>{DOCUMENT_TYPES.map(t=><label key={t}>{t} — dernier numéro réservé<input type="number" min={backup.counters.find(c=>c.key===t+':'+backup.company.numberingBaseline.year)?.last??0} step="1" value={backup.company.numberingBaseline.lastUsed[t]} disabled={busy} onChange={e=>{const n=Number(e.target.value);if(!Number.isSafeInteger(n)||n<0||n>999999)return;setBackup({...backup,company:{...backup.company,numberingBaseline:{...backup.company.numberingBaseline,lastUsed:{...backup.company.numberingBaseline.lastUsed,[t]:n}}}});setConfirmed(false)}}/></label>)}</>}
 <label className="release-confirm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/><span>J’ai conservé la sauvegarde, fermé les autres sessions FACTEA et vérifié les derniers numéros.</span></label><button className="wide" disabled={!confirmed||busy||!!labRepository&&!unified} onClick={()=>void restore()}>{busy?'Reprise en cours…':'Récupérer et ouvrir FACTEA'}</button></>}
 {error&&<p role="alert">{error}</p>}
 </section></main>
}
