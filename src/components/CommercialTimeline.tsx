import {useMemo,useState} from 'react';
import type {CommercialDocument} from '../domain/types.ts';
import {commercialCycle} from '../domain/commercial.ts';
import type {CommercialIssueCode} from '../domain/commercial.ts';
import {labels,statusLabels} from './History.tsx';
const issueLabels:Record<CommercialIssueCode,string>={
 DUPLICATE_ID:'Identifiant de document en double',MISSING_SOURCE:'Document d’origine introuvable',AMBIGUOUS_SOURCE:'Origine ambiguë',CLIENT_CONFLICT:'Clients différents : lien isolé',CYCLE:'Boucle de documents à vérifier',UNUSUAL_LINK:'Lien inhabituel à vérifier',MULTIPLE_INVOICES:'Plusieurs factures actives : vérifier qu’elles sont distinctes',INVALID_INVOICE:'Facture incohérente',DUPLICATE_NUMBER:'Numéro en double',DUPLICATE_PAYMENT:'Paiement en double',CANCELLED_WITH_PAYMENTS:'Facture annulée avec règlements',UNSAFE_TOTAL:'Total non fiable'
};
export function CommercialTimeline({documents,current,onOpen,busy}:{documents:CommercialDocument[];current:CommercialDocument;onOpen:(d:CommercialDocument)=>void;busy:boolean}){
 const cycle=useMemo(()=>commercialCycle([...documents.filter(d=>d.id!==current.id),current],current.id),[documents,current]);
 const [page,setPage]=useState({id:current.id,limit:20});const limit=page.id===current.id?page.limit:20;
 const byId=new Map(cycle.documents.map(d=>[d.id,d])),incoming=new Map(cycle.links.map(l=>[l.to,l]));
 if(current.status==='DRAFT'&&!current.sourceDocumentId&&cycle.documents.length<=1&&!cycle.issues.length)return null;
 const warnings=[...new Set(cycle.issues.map(i=>i.code))];
 return <details className="commercial-timeline"><summary><span>Suivi commercial</span><small>{cycle.documents.length} document{cycle.documents.length!==1?'s':''}{warnings.length?' · À vérifier':''}</small></summary>
  <p className="commercial-hint">Documents reliés par leur origine. Les étapes intermédiaires sont facultatives.</p>
  {warnings.length>0&&<div className="commercial-warnings" role="status">{warnings.map(code=><p key={code}>{issueLabels[code]}</p>)}</div>}
  <ol className="commercial-steps">{cycle.documents.slice(0,limit).map(d=>{const link=incoming.get(d.id),parent=link?byId.get(link.from):undefined,active=d.id===current.id;return <li key={d.id} data-commercial-id={d.id} className={active?'commercial-current':''} aria-current={active?'step':undefined}>
   <div className="commercial-step-main"><span className={'type-mark '+d.type} aria-hidden="true">{d.type==='PROFORMA'?'PF':d.type==='FACTURE'?'F':d.type==='DEVIS'?'D':d.type}</span><div><strong>{labels[d.type]} · {d.number||'Brouillon'}</strong><small>{d.date} · {statusLabels[d.status]}</small>{parent&&<small className="commercial-origin">{link?.kind==='revision'?'Révision de':'Issu de'} {parent.number||labels[parent.type]+' brouillon'}</small>}{active&&<small className="commercial-current-label">Document courant</small>}</div></div>
   {!active&&<button type="button" aria-label={'Ouvrir '+(d.number||labels[d.type]+' brouillon')} disabled={busy} onClick={()=>onOpen(d)}>Ouvrir</button>}
  </li>})}</ol>
  {limit<cycle.documents.length&&<button type="button" className="wide" onClick={()=>setPage({id:current.id,limit:limit+20})}>Afficher {Math.min(20,cycle.documents.length-limit)} suivants</button>}
 </details>
}
