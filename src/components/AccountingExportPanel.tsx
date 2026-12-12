import {companyScopedFilename} from '../domain/osCompanyCatalog.ts';
import {useState,useRef,useEffect} from 'react';
import type {Repository} from '../data/repository.ts';
import {readAccountingSnapshot} from '../data/accountingSnapshot.ts';
import {accountingBundle} from '../domain/accountingBundle.ts';
import {localDate,validDate} from '../domain/documents.ts';
import {decimalMad} from '../domain/managementReport.ts';
type Prepared=Awaited<ReturnType<typeof accountingBundle>>;
const amount=(n:number|null)=>n===null?'Non renseigné':decimalMad(n)+' MAD';
export function AccountingExportPanel({repo}:{repo:Repository}){
 const today=localDate();
 const [from,setFrom]=useState(today.slice(0,7)+'-01'),[to,setTo]=useState(today),[prepared,setPrepared]=useState<Prepared|null>(null),[busy,setBusy]=useState(false),[ack,setAck]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const lock=useRef(false),previewHeading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(prepared&&previewHeading.current){const h=previewHeading.current;h.focus({preventScroll:true});h.scrollIntoView({block:'start',behavior:'auto'})}},[prepared]);
 const clear=()=>{setPrepared(null);setAck(false);setError('');setNotice('')};
 const valid=validDate(from)&&validDate(to)&&from<=to&&to<=today;
 const prepare=async()=>{if(lock.current||!valid)return;lock.current=true;clear();setBusy(true);try{const snapshot=await readAccountingSnapshot(repo,today,from,to);setPrepared(await accountingBundle(snapshot))}catch(e){setError(e instanceof Error?e.message:'Dossier indisponible.')}finally{lock.current=false;setBusy(false)}};
 const download=()=>{if(!prepared||!ack||busy||!valid||prepared.manifest.from!==from||prepared.manifest.to!==to)return;try{const url=URL.createObjectURL(new Blob([prepared.bytes],{type:'application/zip'})),a=document.createElement('a');a.href=url;a.download=companyScopedFilename(repo.name,prepared.filename);document.body.appendChild(a);try{a.click()}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}setNotice('Téléchargement demandé. Vérifiez le fichier dans vos téléchargements.');setAck(false)}catch(e){setError(e instanceof Error?e.message:'Téléchargement indisponible.')}};
 const m=prepared?.manifest,t=m?.totalsCents;
 return <section className="r23-export" aria-label="Dossier comptable">
 <h2>Dossier de transmission</h2><p className="muted">Préparez les factures, dépenses et règlements enregistrés pour votre comptable. Aucune donnée n’est envoyée.</p>
 <div className="r23-period"><label>Du<input aria-label="Du" type="date" value={from} max={today} disabled={busy} onChange={e=>{setFrom(e.target.value);clear()}}/></label><label>Au<input aria-label="Au" type="date" value={to} max={today} disabled={busy} onChange={e=>{setTo(e.target.value);clear()}}/></label></div>
 {!valid&&<p role="alert" className="settings-warning">Choisissez des dates valides, dans l’ordre et au plus tard aujourd’hui.</p>}
 <button type="button" className="primary wide" disabled={!valid||busy} onClick={()=>void prepare()}>{busy?'Préparation locale…':'Préparer le dossier'}</button>
 {m&&t&&<div className="r23-review" aria-label="Aperçu du dossier">
 <h3 tabIndex={-1} ref={previewHeading}>Aperçu du dossier</h3><p className="muted">{m.from} → {m.to} · État enregistré à la lecture</p>
 <dl className="r23-totals">{[{label:'Ventes TTC',count:m.counts.sales,value:t.salesTTCCents},{label:'Dépenses TTC',count:m.counts.purchases,value:t.purchasesTTCCents},{label:'Encaissements',count:m.counts.receipts,value:t.receiptsCents},{label:'Décaissements',count:m.counts.disbursements,value:t.disbursementsCents}].map(r=><div key={r.label}><dt>{r.label} <small>({r.count})</small></dt><dd>{amount(r.value)}</dd></div>)}</dl>
 <p>Ventes HT : <strong>{amount(t.salesHTCents)}</strong> · TVA facturée : <strong>{amount(t.salesVATCents)}</strong></p>
 <p>Dépenses HT : <strong>{amount(t.purchasesHTCents)}</strong></p>
 <p className="muted">Les quatre listes ne sont pas additives. Les règlements suivent leur date propre. Ce dossier ne constitue pas un journal réglementaire ni une déclaration fiscale.</p>
 <div className="backup-risk"><strong>Exceptions financières : {m.counts.issues}</strong><p>Dont HT manquants : {t.unknownPurchaseHTCount}.</p><p><strong>Identités historiques à vérifier : {m.counts.unknownHistoricalIssuer}</strong></p>{!m.ledgerPresent&&<p>Aucun registre de dépenses enregistré : vérifier le périmètre avec votre comptable.</p>}{!m.currentCompany?.name&&<p>Identité actuelle non renseignée.</p>}<p>Les exceptions sont dans un CSV distinct. Contrôlez-les avant utilisation.</p></div>
 <p className="muted">ZIP : 5 CSV, notice, manifeste SHA-256. Données sensibles, fichier non chiffré.</p>
 <label className="release-confirm"><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/><span>Je comprends que le fichier contient des données sensibles non chiffrées et je le transmettrai de manière sécurisée.</span></label>
 <button type="button" className="primary wide" disabled={!ack||busy} onClick={download}>Télécharger le dossier ZIP</button>
 <button type="button" className="wide" onClick={clear}>Effacer l’aperçu</button>
 </div>}
 {error&&<p role="alert" className="settings-warning">{error}</p>}{notice&&<p role="status" className="muted">{notice}</p>}
 </section>
}
