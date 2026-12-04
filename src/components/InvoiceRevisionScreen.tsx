import {InvoiceVersionPdf} from './InvoiceVersionPdf.tsx';
import type {Company} from '../domain/types.ts';
import {useEffect,useRef,useState} from 'react';
import type {CommercialDocument,Line} from '../domain/types.ts';
import type {Repository} from '../data/repository.ts';
import {readInvoiceRevisionWorkspace,saveInvoiceRevision,saveInvoicePresentation} from '../data/invoiceRevisionRepository.ts';
import {invoiceRevisionFields,reviewInvoiceRevision} from '../domain/invoiceRevision.ts';
import type {RevisionFields,RevisionRequest,InvoiceRevisionProposal,DistributionState} from '../domain/invoiceRevision.ts';
import {invoiceRevisionHistory} from '../domain/invoiceRevisionRegistry.ts';
import {recordSnapshot} from '../data/reviewedRecord.ts';
import {localDate,newLine} from '../domain/documents.ts';
import {safeCalculatedTotals} from '../domain/finance.ts';
import {DecimalField} from './DecimalField.tsx';
import {money} from './History.tsx';

const labels:Record<keyof RevisionFields,string>={date:'Date',client:'Client',clientId:'Lien client',clientAddress:'Adresse',clientIce:'ICE',clientIfNumber:'IF',object:'Objet',lines:'Articles',globalDiscountPercent:'Remise globale',dueDate:'Échéance'};
const impacts:Record<string,string>={YEAR_NUMBERING:'Changement d’exercice ou de série : vérification requise.',TAX_PERIOD:'Changement de période fiscale.',FINANCIAL_REVIEW:'Montants ou articles modifiés.',RECIPIENT_REVIEW:'Destinataire modifié.',PAYMENT_REVIEW:'Règlements existants à régulariser.',PAYMENT_DATE_CONFLICT:'Un règlement précède la nouvelle date.',ISSUED_OR_UNKNOWN_REVIEW:'Facture diffusée, comptabilisée ou état inconnu : régularisation à vérifier.'};
const distributionLabels:Record<DistributionState,string>={UNKNOWN:'Je ne sais pas',NOT_SENT_OR_ACCOUNTED:'Ni transmise ni comptabilisée',SENT_OR_ACCOUNTED:'Transmise ou comptabilisée'};
function totalLabel(d:CommercialDocument){try{return money(safeCalculatedTotals(d).totalTTC)}catch{return 'Montant à vérifier'}}
function Values({fields}:{fields:RevisionFields}){
 return <div className="revision-values">
 <dl>{(['date','client','clientAddress','clientIce','clientIfNumber','object','dueDate','globalDiscountPercent'] as const).map(k=><div key={k}><dt>{labels[k]}</dt><dd>{String(fields[k]||'—')}{k==='globalDiscountPercent'?' %':''}</dd></div>)}</dl>
 <div className="revision-lines-read">{fields.lines.map((l,i)=><div key={l.id}><strong>{i+1}. {l.designation}</strong><p>{l.quantity} {l.unit} · {money(l.unitPriceHT)} HT · TVA {l.vatRate}% · Remise {l.discountPercent}%</p></div>)}</div></div>;
}
function Comparison({p,source}:{p:InvoiceRevisionProposal;source:CommercialDocument}){
 return <div className="revision-comparison"><h3>Comparaison avec la facture originale</h3><div className="revision-compare-grid"><div><small>V1 · ORIGINAL</small><strong>{money(p.before.totalTTC)}</strong><p>HT {money(p.before.totalHT)} · TVA {money(p.before.totalVAT)}</p></div><div><small>PROPOSITION</small><strong>{money(p.after.totalTTC)}</strong><p>HT {money(p.after.totalHT)} · TVA {money(p.after.totalVAT)}</p></div></div>
 <p className="revision-delta">Écart TTC : {money(p.deltaCents.ttc/100)}</p>
 <p>Champs modifiés : {p.changes.map(k=>labels[k]).join(', ')}.</p>
 <details open><summary>Valeurs avant / après</summary><div className="revision-compare-grid"><div><h3>Original</h3><Values fields={invoiceRevisionFields(source)}/></div><div><h3>Proposition</h3><Values fields={p.fields}/></div></div></details>
 {p.impacts.map(x=><p className="account-warning" key={x}>{impacts[x]??x}</p>)}
 </div>;
}
type Workspace=Awaited<ReturnType<typeof readInvoiceRevisionWorkspace>>;
export function InvoiceRevisionScreen({repo,documentId,historyOnly,onClose,onSaved,defaultVat,company}:{company:Company;repo:Repository;documentId:string;historyOnly:boolean;onClose:()=>void;onSaved:()=>void;defaultVat:number}){
 const [workspace,setWorkspace]=useState<Workspace|null>(null),[fields,setFields]=useState<RevisionFields|null>(null),[reason,setReason]=useState(''),[reference,setReference]=useState(''),[distribution,setDistribution]=useState<DistributionState>('UNKNOWN'),[review,setReview]=useState<InvoiceRevisionProposal|null>(null),[confirmed,setConfirmed]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[changed,setChanged]=useState(false),[showHistory,setShowHistory]=useState(historyOnly),[loading,setLoading]=useState(true);
 const [selectedVersion,setSelectedVersion]=useState<number|null>(null),[hideDate,setHideDate]=useState(false);
 const lock=useRef(false),reviewRef=useRef<HTMLDivElement>(null),epoch=useRef(0),mounted=useRef(true);
 const source=workspace?.documents.find(d=>d.id===documentId);
 const history=workspace?invoiceRevisionHistory(workspace.registry,workspace.documents,documentId):null;
 const latestPresentation=history?.allVersions.filter(v=>v.kind==='PRESENTATION').at(-1);
 const nextVersion=(history?.allVersions.length??0)+2;
 const pendingPresentation=hideDate&&!latestPresentation?.presentation.hideDate;
 const load=async()=>{const ticket=++epoch.current;setLoading(true);setError('');try{const w=await readInvoiceRevisionWorkspace(repo),d=w.documents.find(x=>x.id===documentId);if(!d||d.type!=='FACTURE'||d.status==='DRAFT')throw Error('Facture introuvable');const h=invoiceRevisionHistory(w.registry,w.documents,documentId);if(!mounted.current||ticket!==epoch.current)return;setWorkspace(w);setFields(structuredClone(h?.versions.at(-1)?.proposal.fields??invoiceRevisionFields(d)));setReview(null);setConfirmed(false);setReason('');setReference('');setDistribution('UNKNOWN');setChanged(false);setHideDate(false)}catch(e){if(mounted.current&&ticket===epoch.current){setWorkspace(null);setFields(null);setError(String(e))}}finally{if(mounted.current&&ticket===epoch.current)setLoading(false)}};
 useEffect(()=>{mounted.current=true;void load();return()=>{mounted.current=false;epoch.current++}},[repo,documentId]);
 useEffect(()=>{if(review){reviewRef.current?.focus();reviewRef.current?.scrollIntoView({block:'start'})}},[review]);
 useEffect(()=>{const leave=(e:BeforeUnloadEvent)=>{if(changed||pendingPresentation){e.preventDefault();e.returnValue=''}};window.addEventListener('beforeunload',leave);return()=>window.removeEventListener('beforeunload',leave)},[changed,pendingPresentation]);
 const invalidate=()=>{setHideDate(false);setChanged(true);setReview(null);setConfirmed(false);setError('');setNotice('')};
 const patch=(v:Partial<RevisionFields>)=>{invalidate();setFields(old=>old?{...old,...v}:old)};
 const linePatch=(i:number,v:Partial<Line>)=>{if(fields)patch({lines:fields.lines.map((l,j)=>i===j?{...l,...v}:l)})};
 const req=():RevisionRequest=>({fields:structuredClone(fields!),reason,reference,distribution,confirmed:true});
 const compare=()=>{if(!source||!fields)return;try{setError('');setConfirmed(false);setReview(reviewInvoiceRevision(source,recordSnapshot(source),req(),new Date()))}catch(e){setReview(null);setError(String(e))}};
 const save=async()=>{if(!workspace||!source||!review||!confirmed||lock.current)return;lock.current=true;setBusy(true);setError('');try{
 const request=req(),checked=reviewInvoiceRevision(source,recordSnapshot(source),request,new Date());
 if(recordSnapshot([checked.fields,checked.changes,checked.impacts,checked.reason,checked.reference,checked.distribution,checked.deltaCents])!==recordSnapshot([review.fields,review.changes,review.impacts,review.reason,review.reference,review.distribution,review.deltaCents]))throw Error('La proposition a changé : comparez à nouveau.');
 const next=await saveInvoiceRevision(repo,workspace,documentId,request);if(!mounted.current)return;setWorkspace(next);setReview(null);setConfirmed(false);setChanged(false);setReason('');setReference('');setDistribution('UNKNOWN');setShowHistory(true);setNotice('Proposition enregistrée. La facture originale reste active.');onSaved();window.scrollTo(0,0)
 }catch(e){if(mounted.current){setError(String(e));setReview(null);setConfirmed(false)}}finally{lock.current=false;if(mounted.current)setBusy(false)}};
 const leave=()=>{if(!busy&&(!(changed||pendingPresentation)||confirm('Quitter sans enregistrer la correction ?')))onClose()};
 const toggle=()=>{if(busy)return;if(showHistory){setShowHistory(false);return}if((changed||pendingPresentation)&&!confirm('Abandonner la correction non enregistrée ?'))return;setShowHistory(true);void load()};
 const saveDatePresentation=async()=>{
 if(!workspace||!source||!pendingPresentation||changed||busy||lock.current||!['FINALIZED','PAID'].includes(source.status))return;
 lock.current=true;setBusy(true);setError('');try{
 const next=await saveInvoicePresentation(repo,workspace,documentId,{hideDate:true,clientBankName:latestPresentation?.presentation.clientBankName??'',reason:'Masquer la date dans la présentation du PDF',confirmed:true});
 if(!mounted.current)return;
 const h=invoiceRevisionHistory(next.registry,next.documents,documentId),v=h?.allVersions.at(-1);
 if(!v||v.kind!=='PRESENTATION'||!v.presentation.hideDate)throw Error('Version de présentation introuvable');
 setWorkspace(next);setHideDate(false);setChanged(false);setShowHistory(true);setSelectedVersion(v.version);onSaved();window.scrollTo(0,0);
 }catch(e){if(mounted.current)setError(String(e))}finally{lock.current=false;if(mounted.current)setBusy(false)}
 };
 const editable=!!source&&['FINALIZED','PAID'].includes(source.status);
 const selected=selectedVersion===1?{kind:'ORIGINAL' as const,version:1 as const}:history?.allVersions.find(v=>v.version===selectedVersion);
 if(selected&&source&&history&&source.status!=='CANCELLED')return <InvoiceVersionPdf key={selected.version} source={history.original} company={company} version={selected} onClose={()=>{setSelectedVersion(null);window.scrollTo(0,0)}}/>;
 if(selectedVersion===1&&source&&!history&&source.status!=='CANCELLED')return <InvoiceVersionPdf source={source} company={company} version={{kind:'ORIGINAL',version:1}} onClose={()=>setSelectedVersion(null)}/>;
 const openVersion=(v:number)=>{setSelectedVersion(v);window.scrollTo(0,0)};
 return <div className="revision-screen"><div className="page-heading"><button className="back" aria-label="Retour à la facture" onClick={leave} disabled={busy}>‹</button><div><small>RÉVISIONS · {source?.number??'FACTURE'}</small><h1>{showHistory?'Historique des versions':'Corriger la facture'}</h1></div></div>
 <p className="revision-warning">L’original reste intact. Une correction enregistrée est une proposition, pas une facture émise.</p>
 {notice&&<p role="status" className="toast">{notice}</p>}{error&&<p role="alert" className="account-warning">{error}</p>}
 {loading?<p role="status">Chargement de l’historique…</p>:!source||!fields?<button className="wide" onClick={()=>void load()}>Réessayer</button>:<>
 <button className="wide" onClick={toggle} disabled={busy||(!editable&&showHistory)}>{showHistory?'Nouvelle correction':'Historique des versions'}</button>
 {showHistory?<section aria-label="Versions enregistrées"><h2>Versions enregistrées</h2>
 <details className="revision-version"><summary>V1 · Facture originale</summary><p>Version enregistrée de la facture · {totalLabel(history?.original??source)}</p>{source.status!=='CANCELLED'&&<button className="wide" onClick={()=>openVersion(1)}>Afficher et partager V1</button>}<Values fields={invoiceRevisionFields(history?.original??source)}/></details>
 {history?.allVersions.map(v=>v.kind==='PRESENTATION'?<details className="revision-version" key={v.version}><summary>V{v.version} · Présentation modifiée</summary><p>{new Date(v.reviewedAt).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'})} · {v.presentation.reason}</p><p>Banque du client : {v.presentation.clientBankName||'Non renseignée'}</p><p>Date affichée : {v.presentation.hideDate?'Vide':history.original.date}</p><p>Montants et données de la facture originale inchangés.</p>{source.status!=='CANCELLED'&&<button className="primary wide" onClick={()=>openVersion(v.version)}>Afficher et partager V{v.version}</button>}</details>:<details className="revision-version" key={v.version}><summary>V{v.version} · Rectification — proposition enregistrée</summary><p>{new Date(v.reviewedAt).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'})} · {v.proposal.reason}</p><p>Référence : {v.proposal.reference} · {distributionLabels[v.proposal.distribution]}</p>{source.status!=='CANCELLED'&&<button className="wide" onClick={()=>openVersion(v.version)}>Partager la proposition V{v.version}</button>}<Comparison p={v.proposal} source={history.original}/></details>)}
 {!history&&<p className="muted">Aucune version supplémentaire enregistrée.</p>}
 <p className="muted">Les versions contiennent les données disponibles, pas les anciens PDF d’émission.</p></section>:editable?<fieldset disabled={busy}>
 <section aria-label="Données de correction"><h2>Date et destinataire</h2><label>Date réelle de l’opération<input type="date" style={{width:'100%',boxSizing:'border-box'}} max={localDate()} value={fields.date} onChange={e=>patch({date:e.target.value})}/></label>
 <div className="recipient-card" aria-label="Présentation de la date"><h3>Date sur le PDF</h3>
 {latestPresentation?.presentation.hideDate?<><p>La présentation V{latestPresentation.version} est enregistrée sans date.</p><button type="button" className="wide" disabled={changed||busy} onClick={()=>{setShowHistory(true);openVersion(latestPresentation.version)}}>Afficher V{latestPresentation.version} sans date</button></>:<><label className="check revision-confirm"><input type="checkbox" checked={hideDate} disabled={changed||busy} onChange={e=>setHideDate(e.target.checked)}/><span>Masquer la date sur le PDF</span></label><small>La date réelle et les données d'origine restent intactes. Cette présentation n'est pas une facture officielle complète.</small>{hideDate&&<button type="button" className="primary wide" disabled={changed||busy} onClick={()=>void saveDatePresentation()}>Enregistrer V{nextVersion} sans date</button>}</>}
 {changed&&<small>Enregistrez ou abandonnez d'abord la correction des données. La présentation est une version distincte.</small>}</div>
 <label>Client<input value={fields.client} maxLength={500} onChange={e=>patch({client:e.target.value,clientId:''})}/></label>
 <label>Adresse<textarea value={fields.clientAddress} maxLength={2000} onChange={e=>patch({clientAddress:e.target.value,clientId:''})}/></label>
 <div className="revision-grid"><label>ICE<input value={fields.clientIce} maxLength={160} onChange={e=>patch({clientIce:e.target.value,clientId:''})}/></label><label>IF<input value={fields.clientIfNumber} maxLength={160} onChange={e=>patch({clientIfNumber:e.target.value,clientId:''})}/></label></div>
 <label>Objet<textarea aria-label="Objet" value={fields.object} maxLength={20000} onChange={e=>patch({object:e.target.value})}/></label><label>Échéance<input type="date" value={fields.dueDate} onChange={e=>patch({dueDate:e.target.value})}/></label></section>
 <section aria-label="Articles de la correction"><div className="section-heading"><h2>Articles</h2><button type="button" disabled={fields.lines.length>=500} onClick={()=>patch({lines:[...fields.lines,newLine(defaultVat)]})}>Ajouter</button></div>
 {fields.lines.map((l,i)=><article key={l.id}><div className="article-head"><h3>Article {i+1}</h3><button disabled={fields.lines.length<=1} onClick={()=>patch({lines:fields.lines.filter((_,j)=>j!==i)})} aria-label={'Supprimer article '+(i+1)}>Supprimer</button></div>
 <label>Désignation<textarea aria-label={'Désignation '+(i+1)} maxLength={20000} value={l.designation} onChange={e=>linePatch(i,{designation:e.target.value})}/></label>
 <div className="revision-grid"><label>Quantité<DecimalField label={'Quantité '+(i+1)} value={l.quantity} onValue={quantity=>linePatch(i,{quantity})}/></label><label>Unité<input aria-label={'Unité '+(i+1)} value={l.unit} maxLength={160} onChange={e=>linePatch(i,{unit:e.target.value})}/></label><label>Prix unitaire HT<DecimalField label={'Prix unitaire HT '+(i+1)} value={l.unitPriceHT} onValue={unitPriceHT=>linePatch(i,{unitPriceHT})}/></label><label>TVA %<DecimalField label={'TVA '+(i+1)} value={l.vatRate} max={100} onValue={vatRate=>linePatch(i,{vatRate})}/></label><label>Remise %<DecimalField label={'Remise '+(i+1)} value={l.discountPercent} max={100} onValue={discountPercent=>linePatch(i,{discountPercent})}/></label></div></article>)}
 <label>Remise globale %<DecimalField label="Remise globale" value={fields.globalDiscountPercent} max={100} onValue={globalDiscountPercent=>patch({globalDiscountPercent})}/></label></section>
 <section aria-label="Justification de correction"><h2>Justification</h2><label>Motif de correction<textarea maxLength={500} value={reason} onChange={e=>{invalidate();setReason(e.target.value)}}/></label><label>Référence justificative<input maxLength={160} value={reference} onChange={e=>{invalidate();setReference(e.target.value)}}/></label><label>État de diffusion et comptabilisation<select value={distribution} onChange={e=>{invalidate();setDistribution(e.target.value as DistributionState)}}>{Object.entries(distributionLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
 <button className="primary wide" disabled={pendingPresentation} onClick={compare}>Comparer les versions</button></section>
 {review&&<section aria-label="Revue de correction"><div ref={reviewRef} tabIndex={-1}><Comparison p={review} source={source}/></div><label className="check revision-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>Je confirme les modifications et la conservation de l’original.</span></label><button className="primary wide" disabled={!confirmed||busy} onClick={()=>void save()}>Enregistrer la proposition</button></section>}
 </fieldset>:<p className="account-warning">Cette facture n’est plus corrigeable.</p>}
 <button className="wide" disabled={busy} onClick={leave}>Retour à la facture</button></>}
 </div>;
}
