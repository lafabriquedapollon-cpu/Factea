import {useEffect,useRef,useState} from 'react';
import type {CommercialDocument,Company} from '../domain/types.ts';
import {versionPdfPlan} from '../domain/versionPdf.ts';
import type {ViewableVersion} from '../domain/versionPdf.ts';
import {nativePdfShare} from '../domain/share.ts';
import {PdfCanvas} from './PdfCanvas.tsx';
export function UnifiedVersionPdf({entry,current,company,onClose}:{entry:ViewableVersion;current:CommercialDocument;company:Company;onClose:()=>void}){
 const [result,setResult]=useState<{file:File;url:string;plan:ReturnType<typeof versionPdfPlan>}|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false);
 useEffect(()=>{let alive=true,url='';setResult(null);setError('');setNotice('');
  void import('../pdf/render.ts').then(({renderPdf})=>{if(!alive)return;const plan=versionPdfPlan(entry,current,company),blob=renderPdf(plan.doc,plan.issuer,plan.theme,plan.options,undefined,plan.unified).pdf.output('blob');
   url=URL.createObjectURL(blob);const file=new File([blob],current.number.replace(/[^a-zA-Z0-9_-]/g,'_')+'-V'+entry.version+'-reconstruction.pdf',{type:'application/pdf'});setResult({file,url,plan});
  }).catch(e=>{if(alive)setError(String(e))});return()=>{alive=false;if(url)URL.revokeObjectURL(url)}
 },[entry,current,company]);
 return <section className="pdf-preview" aria-label="Visionneuse PDF unifiée"><div className="pdf-heading"><div><h2>PDF · V{entry.version}</h2><small>{current.number}</small></div><button disabled={busy} onClick={onClose}>Retour aux versions</button></div>
 {result&&<><p className="pdf-notice">{result.plan.notice}</p><small>{result.plan.provenance}</small>{!result.plan.identityKnown&&<p role="alert">Identité historique inconnue : réglages actuels utilisés, partage désactivé.</p>}{result.plan.unified.cancelled&&<p role="alert">Document annulé : consultation uniquement, partage désactivé.</p>}
 <div className="pdf-actions pdf-main-actions"><a href={result.url} target="_blank" rel="noopener noreferrer">Ouvrir le PDF</a><a href={result.url} download={result.file.name}>Télécharger PDF</a><button className="primary" disabled={busy||!result.plan.shareAllowed} onClick={async()=>{if(lock.current)return;lock.current=true;setBusy(true);try{const state=await nativePdfShare(navigator,result.file,result.plan.subject,result.plan.message);setNotice(state==='shared'?'Partage demandé au système.':state==='cancelled'?'Partage annulé.':'Partage indisponible : téléchargez le PDF.')}finally{lock.current=false;setBusy(false)}}}>Partager PDF + texte</button></div><PdfCanvas key={result.url} file={result.file}/></>}
 {error&&<p role="alert">{error}</p>}{!result&&!error&&<p role="status">Génération du PDF…</p>}{notice&&<p role="status">{notice}</p>}</section>
}
