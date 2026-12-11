import {UnifiedVersionPdf} from './UnifiedVersionPdf.tsx';
import {useState,useRef,useEffect,useLayoutEffect} from 'react';
import type {CommercialDocument,Company,Line,Client,CatalogItem} from '../domain/types.ts';
import type {VersionWorkspace} from '../data/documentVersionRepository.ts';
import type {ContinuationRequest} from '../domain/documentVersionContinuation.ts';
import {readDocumentVersionContinuation} from '../domain/documentVersionContinuation.ts';
import {projectLegacyDocumentTimelines} from '../domain/documentVersionCompatibility.ts';
import type {LegacyDocumentVersion} from '../domain/documentVersionCompatibility.ts';
import type {DocumentVersion,FrozenPresentation,DocumentContentPatch} from '../domain/documentVersion.ts';
import {documentActionPolicy,versionContentEqual} from '../domain/documentVersion.ts';
import {captureIssuer} from '../domain/issuer.ts';
import {defaultPresentation} from '../domain/presentation.ts';
import type {PresentationOptions} from '../domain/presentation.ts';
import {newLine} from '../domain/documents.ts';
import {THEMES,THEME_IDS} from '../pdf/themes.ts';
import {recordSnapshot} from '../data/reviewedRecord.ts';
import {DecimalField} from './DecimalField.tsx';
import {RichField} from './RichField.tsx';
import {ProformaConditions} from './ProformaConditions.tsx';
import {safeCalculatedTotals,unitTTCFromHT,unitHTFromTTC,htAtNewVatKeepingTTC} from '../domain/finance.ts';
import {money} from './History.tsx';

type Entry=DocumentVersion|LegacyDocumentVersion;
export function unifiedTimeline(w:VersionWorkspace,id:string):Entry[]{
 const native=w.versions.native.find(c=>c.documentId===id);
 if(native)return native.entries;
 const c=w.versions.continuations.find(x=>x.documentId===id);
 if(c)return [...readDocumentVersionContinuation(c,w.documents,w.legacy).legacy,...c.entries];
 return projectLegacyDocumentTimelines(w.documents,w.legacy).find(t=>t.documentId===id)?.versions??[];
}
const names={ORIGINAL:'Original',PRESENTATION:'Présentation',COMMERCIAL_REVISION:'Révision commerciale',RECTIFICATION_PROPOSAL:'Proposition de rectification'};
const fields=['date','client','clientId','clientAddress','clientIce','clientIfNumber','object','objectMarks','lines','globalDiscountPercent','dueDate','blShowPrices','proformaTerms'] as const;
function getPatch(parent:CommercialDocument,d:CommercialDocument):DocumentContentPatch{return Object.fromEntries(fields.filter(k=>recordSnapshot(parent[k])!==recordSnapshot(d[k])).map(k=>[k,d[k]]))}
function initialPresentation(entry:Entry,company:Company,lockedIssuer?:FrozenPresentation['issuer']):FrozenPresentation{
 if(!('provenance' in entry))return structuredClone(entry.presentation);
 return {theme:company.pdfTemplate,options:{...defaultPresentation(),hideDate:entry.presentation.hideDate,clientBankName:entry.presentation.clientBankName??''},issuer:lockedIssuer??entry.presentation.issuer??captureIssuer(company)};
}
export function UnifiedDocumentEditor({workspace,documentId,company,clients=[],catalog=[],onSave,onClose,onPdf,enablePdf=false,archiveName,archiveSchema=15,initialMode='edit'}:{workspace:VersionWorkspace;documentId:string;company:Company;clients?:Client[];catalog?:CatalogItem[];onSave:(expected:VersionWorkspace,id:string,request:ContinuationRequest)=>Promise<VersionWorkspace>;onClose:()=>void;onPdf?:(entry:Entry)=>void;enablePdf?:boolean;archiveName?:string;archiveSchema?:15|16|17;initialMode?:'edit'|'history'|'pdf'}){
 const [w,setW]=useState(workspace),[mode,setMode]=useState<'edit'|'history'>(()=>workspace.documents.find(d=>d.id===documentId)?.status==='CANCELLED'?'history':initialMode==='pdf'?'history':initialMode),[parent,setParent]=useState(()=>unifiedTimeline(workspace,documentId).at(-1)?.version??1);
 const timeline=unifiedTimeline(w,documentId),source=w.documents.find(d=>d.id===documentId),entry=timeline.find(v=>v.version===parent);
 const [pdfEntry,setPdfEntry]=useState<Entry|null>(()=>enablePdf&&initialMode==='pdf'?unifiedTimeline(workspace,documentId).at(-1)??null:null);
 const openPdf=onPdf??(enablePdf?setPdfEntry:undefined);
 useLayoutEffect(()=>{if(pdfEntry)window.scrollTo(0,0)},[pdfEntry]);
 const lockedIssuer=w.versions.continuations.find(c=>c.documentId===documentId)?.entries[0]?.presentation.issuer;
 const [draft,setDraft]=useState(()=>structuredClone(entry?.document)),[presentation,setPresentation]=useState(()=>entry?initialPresentation(entry,company,lockedIssuer):null);
 const [reason,setReason]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false),[ttc,setTtc]=useState<Record<string,boolean>>({});
 const [folded,setFolded]=useState<Record<string,boolean>>(()=>Object.fromEntries((draft?.lines??[]).slice(0,-1).map(l=>[l.id,true]))),pendingArticle=useRef<string|null>(null);
 useLayoutEffect(()=>{const id=pendingArticle.current;if(!id||mode!=='edit')return;const el=document.getElementById('version-article-'+id);if(el){pendingArticle.current=null;el.focus({preventScroll:true});el.scrollIntoView({block:'start',behavior:'instant'})}},[draft?.lines,mode]);
 const policy=source?documentActionPolicy(source.type,source.status):null;
 const legacy=entry&&'provenance' in entry;
 const missingIssuer=!!legacy&&!entry.presentation.issuer&&!lockedIssuer;
 const originalPresentation=entry?initialPresentation(entry,company,lockedIssuer):null;
 const changed=!!draft&&!!entry&&(!versionContentEqual(draft,entry.document)||recordSnapshot(presentation)!==recordSnapshot(originalPresentation));
 const dirty=changed||!!reason.trim()||confirmed;
 const proposal=!!entry&&!!draft&&(entry.kind==='RECTIFICATION_PROPOSAL'||draft.type==='FACTURE'&&!versionContentEqual(draft,entry.document));
 useEffect(()=>{const listener=(e:BeforeUnloadEvent)=>{if(dirty||busy){e.preventDefault();e.returnValue=''}};window.addEventListener('beforeunload',listener);return()=>window.removeEventListener('beforeunload',listener)},[dirty,busy]);
 function select(v:Entry){if(lock.current||dirty&&!confirm('Abandonner les modifications non enregistrées ?'))return false;setParent(v.version);setDraft(structuredClone(v.document));setPresentation(initialPresentation(v,company,lockedIssuer));setReason('');setConfirmed(false);setError('');setTtc({});pendingArticle.current=null;setFolded(Object.fromEntries(v.document.lines.slice(0,-1).map(l=>[l.id,true])));return true}
 function patch(p:DocumentContentPatch){setDraft(d=>d?{...d,...p}:d);setError('')}
 function options(p:Partial<PresentationOptions>){setPresentation(v=>v?{...v,options:{...v.options,...p}}:v);setError('')}
 async function save(){if(lock.current||!policy?.createVersion||!draft||!entry||!presentation||!reason.trim()||missingIssuer&&!confirmed)return;
  lock.current=true;setBusy(true);setError('');
  try{const request:ContinuationRequest={parent:entry.version,patch:getPatch(entry.document,draft),presentation:structuredClone(presentation),reason:reason.trim(),...(missingIssuer?{confirmCurrentIssuer:true as const}:{})};
   const next=await onSave(w,documentId,request),saved=unifiedTimeline(next,documentId).at(-1);if(!saved||'provenance' in saved)throw Error('Version enregistrée introuvable');
   setW(next);setParent(saved.version);setDraft(structuredClone(saved.document));setPresentation(structuredClone(saved.presentation));setReason('');setConfirmed(false);setMode('history');setFolded(Object.fromEntries(saved.document.lines.slice(0,-1).map(l=>[l.id,true])));
  }catch(e){setError(String(e))}finally{lock.current=false;setBusy(false)}
 }
 if(!source||!entry||!draft||!presentation||!policy)return <section role="alert">Document ou historique indisponible. <button onClick={onClose}>Retour</button></section>;
 if(pdfEntry)return <UnifiedVersionPdf key={pdfEntry.version} entry={pdfEntry} current={source} company={company} archiveName={archiveName} archiveSchema={archiveSchema} onClose={()=>{setPdfEntry(null);setMode('history')}}/>;
 const o=presentation.options,editable=policy.createVersion&&!busy,update=(i:number,p:Partial<Line>)=>patch({lines:draft.lines.map((l,j)=>i===j?{...l,...p}:l)});
 const addArticle=()=>{if(!editable)return;const line=newLine(company.defaultVatRate);pendingArticle.current=line.id;setFolded(Object.fromEntries(draft.lines.map(l=>[l.id,true])));patch({lines:[...draft.lines,line]})};
 let total='À vérifier';try{total=money(safeCalculatedTotals(draft).totalTTC)}catch{}
 return <div className="revision-screen unified-document-editor"><div className="page-heading"><button className="back" disabled={busy} onClick={()=>{if(!dirty||confirm('Quitter sans enregistrer ?'))onClose()}} aria-label="Retour">‹</button><div><h1>{mode==='edit'?'Modifier le document':'Versions du document'}</h1><small>{source.number} · V{parent}</small></div></div>
 <nav aria-label="Parcours document" className="unified-doc-nav"><button disabled={busy||!policy.createVersion} aria-pressed={mode==='edit'} onClick={()=>setMode('edit')}>Modifier</button><button disabled={!openPdf||busy||dirty} onClick={()=>openPdf?.(entry)}>PDF / Partager</button><button disabled={busy} aria-pressed={mode==='history'} onClick={()=>setMode('history')}>Versions</button></nav>
 {mode==='history'?<section><h2>Historique</h2>{[...timeline].reverse().map(v=><article key={v.version}><strong>V{v.version} · {names[v.kind]}</strong><p>{v.reason??'Motif historique inconnu'}</p><small>{'provenance' in v?'Historique partiel · PDF exact inconnu':archiveName?'Snapshot enregistré · ouvrir pour vérifier le PDF':'Snapshot enregistré · PDF non archivé'}</small><div className="unified-doc-nav"><button disabled={!policy.createVersion||busy} onClick={()=>{if(select(v))setMode('edit')}}>Modifier depuis V{v.version}</button><button disabled={!openPdf||busy||dirty} onClick={()=>openPdf?.(v)}>PDF V{v.version}</button></div></article>)}</section>:<>
 <section><label>Version de départ<select value={parent} disabled={!editable} onChange={e=>{const v=timeline.find(x=>x.version===Number(e.target.value));if(v)select(v)}}>{timeline.map(v=><option key={v.version} value={v.version}>V{v.version} · {names[v.kind]}</option>)}</select></label>{legacy&&<p className="revision-warning">Historique partiel : le modèle antérieur est inconnu. La nouvelle version figera les réglages choisis ici.</p>}</section>
 <fieldset disabled={!editable}><section><h2>Contenu</h2><label>Date réelle<input type="date" value={draft.date} onChange={e=>patch({date:e.target.value})}/></label><label className="check"><input type="checkbox" checked={o.hideDate} onChange={e=>options({hideDate:e.target.checked})}/>Masquer la date sur le PDF</label>
 {o.hideDate&&draft.type==='FACTURE'&&<p className="revision-warning">La date originale reste enregistrée. Une facture sans date ne constitue pas une facture officielle complète.</p>}
 <label>Client<input value={draft.client} onChange={e=>patch({client:e.target.value,clientId:''})}/></label>{clients.length>0&&<label>Choisir un client<select value={draft.clientId} onChange={e=>{const c=clients.find(x=>x.id===e.target.value);if(c)patch({clientId:c.id,client:c.company||c.name,clientAddress:c.address,clientIce:c.ice,clientIfNumber:c.ifNumber})}}><option value="">Saisie libre</option>{clients.map(c=><option key={c.id} value={c.id}>{c.company||c.name}</option>)}</select></label>}
 <label>Adresse<textarea value={draft.clientAddress} onChange={e=>patch({clientAddress:e.target.value})}/></label><div className="revision-grid"><label>ICE client<input value={draft.clientIce} onChange={e=>patch({clientIce:e.target.value})}/></label><label>IF client<input value={draft.clientIfNumber} onChange={e=>patch({clientIfNumber:e.target.value})}/></label></div>
 {draft.type==='FACTURE'&&<label>Échéance<input type="date" value={draft.dueDate} onChange={e=>patch({dueDate:e.target.value})}/></label>}
 <RichField key={'object-'+parent} label="Objet" text={draft.object} marks={draft.objectMarks} disabled={!editable} onChange={(object,objectMarks)=>patch({object,objectMarks})}/></section>
 <section><div className="section-heading"><h2>Articles</h2><button type="button" onClick={addArticle}>+ Ajouter</button></div>{[...draft.lines].reverse().map(l=>{const i=draft.lines.findIndex(x=>x.id===l.id);return <article key={l.id} id={'version-article-'+l.id} tabIndex={-1} data-article-number={i+1} className={'article-entry '+(folded[l.id]?'r10-folded':'')}><div className="article-head"><div><h3>Article {i+1}</h3>{folded[l.id]&&<small>{l.designation||'Sans désignation'} · {l.quantity} {l.unit}</small>}</div><button type="button" aria-expanded={!folded[l.id]} aria-controls={'version-line-'+l.id} aria-label={(folded[l.id]?'Déplier':'Replier')+' article '+(i+1)} onClick={()=>setFolded({...folded,[l.id]:!folded[l.id]})}>{folded[l.id]?'Déplier':'Replier'}</button></div><div id={'version-line-'+l.id} hidden={!!folded[l.id]}>{catalog.length>0&&<label>Catalogue<select value="" onChange={e=>{const c=catalog.find(x=>x.id===e.target.value);if(c)update(i,{designation:c.designation,designationMarks:[],unit:c.unit,unitPriceHT:c.lastUnitPriceHT,vatRate:c.vatRate})}}><option value="">Sélectionner</option>{catalog.map(c=><option key={c.id} value={c.id}>{c.designation}</option>)}</select></label>}
 <RichField label={'Désignation '+(i+1)} text={l.designation} marks={l.designationMarks} disabled={!editable} onChange={(designation,designationMarks)=>update(i,{designation,designationMarks})}/>
 <div className="revision-grid"><label>Quantité<DecimalField label={'Quantité '+(i+1)} value={l.quantity} onValue={quantity=>update(i,{quantity})}/></label><label>Unité<input value={l.unit} onChange={e=>update(i,{unit:e.target.value})}/></label><label>Prix {ttc[l.id]?'TTC':'HT'}<DecimalField key={ttc[l.id]?'ttc':'ht'} label={'Prix '+(ttc[l.id]?'TTC':'HT')+' '+(i+1)} value={ttc[l.id]?unitTTCFromHT(l.unitPriceHT,l.vatRate):l.unitPriceHT} onValue={n=>update(i,{unitPriceHT:ttc[l.id]?unitHTFromTTC(n,l.vatRate):n})}/></label><button type="button" onClick={()=>setTtc(t=>({...t,[l.id]:!t[l.id]}))}>Mode {ttc[l.id]?'HT':'TTC'}</button><label>TVA %<DecimalField label={'TVA '+(i+1)} value={l.vatRate} max={100} onValue={vatRate=>update(i,{vatRate,...(ttc[l.id]?{unitPriceHT:htAtNewVatKeepingTTC(l.unitPriceHT,l.vatRate,vatRate)}:{})})}/></label><label>Remise %<DecimalField label={'Remise '+(i+1)} value={l.discountPercent} max={100} onValue={discountPercent=>update(i,{discountPercent})}/></label></div><button disabled={draft.lines.length<=1} onClick={()=>patch({lines:draft.lines.filter((_,j)=>i!==j)})}>Retirer l’article {i+1}</button><button type="button" className="article-next wide" onClick={addArticle}>+ Ajouter l’article {draft.lines.length+1}</button></div></article>})}<label>Remise globale %<DecimalField label="Remise globale" value={draft.globalDiscountPercent} max={100} onValue={globalDiscountPercent=>patch({globalDiscountPercent})}/></label><strong>Total TTC : {total}</strong></section>
 {draft.type==='PROFORMA'&&<ProformaConditions key={'pf-'+parent} document={{...draft,status:'DRAFT'}} onChange={proformaTerms=>patch({proformaTerms})}/>}
 <section><h2>Présentation</h2><label>Modèle PDF<select value={presentation.theme} onChange={e=>setPresentation(p=>p?{...p,theme:e.target.value as FrozenPresentation['theme']}:p)}>{THEME_IDS.map(t=><option key={t} value={t}>{THEMES[t].label}</option>)}</select></label><label>Banque du client<input maxLength={120} value={o.clientBankName} onChange={e=>options({clientBankName:e.target.value})} onBlur={()=>options({clientBankName:o.clientBankName.trim()})}/></label>
 <label className="check"><input type="checkbox" checked={o.observations} onChange={e=>options({observations:e.target.checked,text:e.target.checked?o.text:''})}/>Afficher les observations</label>{o.observations&&<><label>Observations<textarea maxLength={1000} value={o.text} onChange={e=>options({text:e.target.value})}/></label><label>Position<select value={o.position} onChange={e=>options({position:e.target.value==='above'?'above':'below'})}><option value="above">Au-dessus du tableau</option><option value="below">En dessous</option></select></label></>}
 <label className="check"><input type="checkbox" checked={o.bank} onChange={e=>options({bank:e.target.checked,bankName:'',bankConfirmed:false})}/>Banque de l’émetteur</label>{o.bank&&(presentation.issuer.identity.bankName.trim()?<p>{presentation.issuer.identity.bankName}</p>:<><label>Nom de la banque<input maxLength={120} value={o.bankName} onChange={e=>options({bankName:e.target.value,bankConfirmed:false})}/></label><label className="check"><input type="checkbox" checked={o.bankConfirmed} onChange={e=>options({bankConfirmed:e.target.checked})}/>Confirmer la banque et sa cohérence avec le RIB</label></>)}
 <label className="check"><input type="checkbox" disabled={!presentation.issuer.identity.rib.trim()} checked={o.rib} onChange={e=>options({rib:e.target.checked})}/>Afficher le RIB</label><label className="check"><input type="checkbox" disabled={!presentation.issuer.identity.ice.trim()} checked={o.ice} onChange={e=>options({ice:e.target.checked})}/>Afficher l’ICE</label>
 {draft.type==='BL'&&<label className="check"><input type="checkbox" checked={draft.blShowPrices} onChange={e=>patch({blShowPrices:e.target.checked})}/>Afficher les prix du BL</label>}</section>
 <section><h2>Enregistrer la version</h2>{proposal&&<p className="revision-warning">Proposition de rectification : aucune modification comptable ni activation de la facture originale.</p>}{missingIssuer&&<label className="check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Confirmer l’identité actuelle de l’émetteur, non historique</label>}<label>Motif<textarea maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label><button className="primary wide" disabled={busy||!reason.trim()||(!changed&&!legacy)||missingIssuer&&!confirmed} onClick={()=>void save()}>Enregistrer V{timeline.length+1}</button></section></fieldset></>}
 {error&&<p role="alert">{error}</p>}</div>
}
