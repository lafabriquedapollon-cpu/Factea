import {companyScopedFilename} from '../domain/osCompanyCatalog.ts';
import {recordSnapshot} from '../data/reviewedRecord.ts';
import {useEffect,useRef,useState} from 'react';
import type {CommercialDocument,Company} from '../domain/types.ts';
import {versionPdfPlan,versionPdfFilename} from '../domain/versionPdf.ts';
import type {ViewableVersion} from '../domain/versionPdf.ts';
import {nativePdfShare} from '../domain/share.ts';
import {PdfCanvas} from './PdfCanvas.tsx';
export function UnifiedVersionPdf({entry,current,company,onClose,archiveName,archiveSchema=15,expectedArchiveSha,backLabel='Retour aux versions'}:{entry:ViewableVersion;current:CommercialDocument;company:Company;onClose:()=>void;archiveName?:string;archiveSchema?:15|16|17;expectedArchiveSha?:string;backLabel?:string}){
 const [result,setResult]=useState<{file:File;url:string;plan:ReturnType<typeof versionPdfPlan>;archivedAt:string|null;sha:string|null;reviewed:ViewableVersion;reviewedSource:string}|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false);
 useEffect(()=>{let alive=true,url='';setResult(null);setError('');setNotice('');
  void (async()=>{
   const plan=versionPdfPlan(entry,current,company);
   let archivedAt:string|null=null,sha:string|null=null,blob:Blob;
   if(archiveName&&!('provenance' in entry)){
    const services=await import('../data/archiveRepository.ts');
    const read=archiveSchema===17?services.readOsSimulationArchiveVersionLab:archiveSchema===16?services.readSimulationArchiveVersion:services.readArchiveLabVersion,write=archiveSchema===17?services.archiveOsSimulationVersionLab:archiveSchema===16?services.archiveSimulationVersion:services.archiveLabVersion;
    const args=[archiveName,current.id,entry.version,recordSnapshot(entry),recordSnapshot(current)] as const;
    let row=await read(...args);
    if(!alive)return;
    if(expectedArchiveSha&&(!row||row.sha!==expectedArchiveSha))throw Error('Archive attendue absente ou modifiée');
    if(!row&&!plan.unified.cancelled&&!expectedArchiveSha)row=await write(...args);
    if(row){blob=new Blob([new Uint8Array(row.bytes)],{type:'application/pdf'});archivedAt=row.archivedAt;sha=row.sha}
    else{const {renderPdf}=await import('../pdf/render.ts');blob=renderPdf(plan.doc,plan.issuer,plan.theme,plan.options,undefined,plan.unified).pdf.output('blob')}
   }else{const {renderPdf}=await import('../pdf/render.ts');blob=renderPdf(plan.doc,plan.issuer,plan.theme,plan.options,undefined,plan.unified).pdf.output('blob')}
   if(!alive)return;
   url=URL.createObjectURL(blob);const file=new File([blob],companyScopedFilename(archiveName,versionPdfFilename(current.number,entry.version,!!archivedAt)),{type:'application/pdf'});setResult({file,url,plan,archivedAt,sha,reviewed:structuredClone(entry),reviewedSource:recordSnapshot(current)});
  })().catch(e=>{if(alive)setError(String(e))});return()=>{alive=false;if(url)URL.revokeObjectURL(url)}
 },[entry,current,company,archiveName,archiveSchema,expectedArchiveSha]);
 const diffuse=async(kind:'open'|'download'|'share')=>{
  if(!result||lock.current||!result.plan.shareAllowed)return;
  lock.current=true;setBusy(true);setNotice('');
  // Reserve the popup synchronously during the click; no PDF is exposed before verification.
  const popup=kind==='open'?window.open('about:blank','_blank'):null;
  if(popup)popup.opener=null;
  try{
   if(archiveName){
    const services=await import('../data/archiveRepository.ts');
    const authorize=archiveSchema===17?services.authorizeOsSimulationArchiveDiffusionLab:archiveSchema===16?services.authorizeSimulationArchiveDiffusion:services.authorizeArchiveDiffusion;
    await authorize(archiveName,current.id,result.reviewed,result.reviewedSource,result.sha);
   }
   if(kind==='open'){if(!popup)throw Error('Ouverture bloquée : utilisez le téléchargement.');popup.location.href=result.url}
   else if(kind==='download'){const a=document.createElement('a');a.href=result.url;a.download=result.file.name;document.body.append(a);a.click();a.remove()}
   else{const state=await nativePdfShare(navigator,result.file,result.plan.subject,result.plan.message);setNotice(state==='shared'?'Partage demandé au système.':state==='cancelled'?'Partage annulé.':'Partage indisponible : téléchargez le PDF.')}
  }catch(e){popup?.close();setNotice('');setError(String(e));setResult(null)}
  finally{lock.current=false;setBusy(false)}
 };
 return <section className="pdf-preview" aria-label="Visionneuse PDF unifiée"><div className="pdf-heading"><div><h2>PDF · V{entry.version}</h2><small>{current.number}</small></div><button disabled={busy} onClick={onClose}>{backLabel}</button></div>
 {result&&<><p className="pdf-notice">{result.plan.notice}</p><small>{result.archivedAt?'PDF archivé · empreinte SHA-256 vérifiée. Archive créée le '+new Date(result.archivedAt).toLocaleString('fr-FR')+' ; ne prouve pas la date d’émission.':result.plan.provenance}</small>{!result.plan.identityKnown&&<p role="alert">Identité historique inconnue : réglages actuels utilisés, partage désactivé.</p>}{result.plan.unified.cancelled&&<p role="alert">Document annulé : consultation uniquement, diffusion désactivée.</p>}
 <div className="pdf-actions pdf-main-actions">{archiveName?result.plan.shareAllowed&&<><a href="#" aria-disabled={busy} onClick={e=>{e.preventDefault();void diffuse('open')}}>Ouvrir le PDF</a><a href="#" aria-disabled={busy} onClick={e=>{e.preventDefault();void diffuse('download')}}>Télécharger PDF</a></>:<><a href={result.url} target="_blank" rel="noopener noreferrer">Ouvrir le PDF</a><a href={result.url} download={result.file.name}>Télécharger PDF</a></>}<button className="primary" disabled={busy||!result.plan.shareAllowed} onClick={()=>void diffuse('share')}>Partager PDF + texte</button></div><PdfCanvas key={result.url} file={result.file}/></>}
 {error&&<p role="alert">PDF indisponible : {error}. Aucun autre PDF n’a été substitué.</p>}{!result&&!error&&<p role="status">Génération du PDF…</p>}{notice&&<p role="status">{notice}</p>}</section>
}
