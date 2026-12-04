import {useEffect,useState} from 'react';
import type {CommercialDocument,Company} from '../domain/types.ts';
import type {PresentationRequest} from '../domain/invoiceRevisionRegistry.ts';
import type {InvoiceRevisionProposal} from '../domain/invoiceRevision.ts';
import {defaultPresentation} from '../domain/presentation.ts';
import {updateMarks} from '../domain/richText.ts';
import {nativePdfShare} from '../domain/share.ts';
import {PdfCanvas} from './PdfCanvas.tsx';
type Version={kind:'ORIGINAL';version:1}|{kind:'PRESENTATION';version:number;presentation:PresentationRequest}|{kind:'RECTIFICATION';version:number;proposal:InvoiceRevisionProposal};
export function InvoiceVersionPdf({source,company,version,onClose}:{source:CommercialDocument;company:Company;version:Version;onClose:()=>void}){
 const [undated,setUndated]=useState(()=>version.kind==='PRESENTATION'&&version.presentation.hideDate),[result,setResult]=useState<{key:string;url:string;file:File}|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const correction=version.kind==='RECTIFICATION',mayUndate=version.kind==='PRESENTATION'&&version.presentation.hideDate;
 const key=JSON.stringify([source.id,version.version,undated]);
 const label=source.number+' · V'+version.version;
 const subject=correction?'Proposition de rectification '+label:undated?'Document '+label:'Facture '+label;
 const message=correction?'Veuillez trouver la proposition de rectification '+label+'. Elle ne remplace pas la facture originale.':undated?'Veuillez trouver ci-joint le document '+label+'.':'Veuillez trouver la facture '+label+'.';
 useEffect(()=>{let alive=true,url='';setResult(null);setError('');setNotice('');
  void import('../pdf/render.ts').then(({renderPdf})=>{if(!alive)return;
   const doc=correction&&version.kind==='RECTIFICATION'?{...structuredClone(source),...structuredClone(version.proposal.fields),objectMarks:updateMarks(source.object,version.proposal.fields.object,source.objectMarks??[])}:structuredClone(source);
   const options=version.kind==='PRESENTATION'?{...defaultPresentation(),hideDate:undated,clientBankName:version.presentation.clientBankName}:null;
   const mode=correction?'CORRECTION_PROPOSAL':undated?'UNDATED_COPY':'DATED_PRESENTATION';
   const blob=renderPdf(doc,company,company.pdfTemplate,options,mode).pdf.output('blob');
   url=URL.createObjectURL(blob);const name=source.number.replace(/[^a-zA-Z0-9_-]/g,'_')+'-V'+version.version+(correction?'-proposition':'')+'.pdf';
   setResult({key,url,file:new File([blob],name,{type:'application/pdf'})});
  }).catch(e=>{if(alive)setError(String(e))});return()=>{alive=false;if(url)URL.revokeObjectURL(url)};
 },[source,company,version,key,undated,correction]);
 const ready=result?.key===key?result:null;
 return <section className="pdf-preview" aria-label="PDF de la version"><div className="pdf-heading"><h2>Version {version.version} · {source.number}</h2><button disabled={busy} onClick={onClose}>Retour aux versions</button></div>
 <p className="pdf-notice">{correction?'Proposition à transmettre pour validation, pas une facture rectificative émise.':mayUndate?'Cette version a été enregistrée sans date. Décochez l’option pour réafficher la date réelle.':'PDF régénéré à partir de cette version enregistrée.'}</p>
 {!source.issuerSnapshot&&<p role="alert">Identité historique absente : les réglages actuels sont utilisés. Vérifiez avant envoi.</p>}
 {mayUndate&&<label className="check"><input type="checkbox" checked={undated} disabled={busy} onChange={e=>setUndated(e.target.checked)}/>Partager sans date</label>}
 {undated&&<p className="pdf-notice" role="status">Document sans date : cette présentation ne constitue pas une facture officielle complète. La date originale reste enregistrée. Cet avertissement est affiché uniquement dans FACTEA.</p>}
 <small>Régénération du PDF, pas un fichier d'émission archivé. L'historique et l'original restent inchangés.</small>
 {error&&<p role="alert">{error}</p>}{!ready&&!error&&<p role="status">Génération du PDF…</p>}
 {ready&&<><div className="pdf-actions pdf-main-actions"><a href={ready.url} target="_blank" rel="noopener noreferrer">Ouvrir le PDF</a><a href={ready.url} download={ready.file.name}>Télécharger PDF</a><button className="primary" disabled={busy} onClick={async()=>{setBusy(true);try{const status=await nativePdfShare(navigator,ready.file,subject,message);setNotice(status==='shared'?'Partage demandé au système.':status==='cancelled'?'Partage annulé.':'Partage indisponible : téléchargez le PDF puis joignez-le manuellement.')}finally{setBusy(false)}}}>Partager PDF + texte</button></div><PdfCanvas key={ready.url} file={ready.file}/></>}
 {notice&&<p role="status">{notice}</p>}</section>
}
