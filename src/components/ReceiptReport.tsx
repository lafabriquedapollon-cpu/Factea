import {useEffect,useMemo,useState} from 'react';
import type {CommercialDocument} from '../domain/types.ts';
import {receiptReport,receiptCsv,receiptMethodLabels} from '../domain/receiptReport.ts';
import type {ReceiptReport as Report} from '../domain/receiptReport.ts';
import {money} from './History.tsx';
const amount=(c:number)=>money(c/100);
const fmt=(s:string)=>s.split('-').reverse().join('/');
export function ReceiptReport({docs,today,firstReceipt,onClose}:{docs:CommercialDocument[];today:string;firstReceipt:string;onClose:()=>void}){
 const [from,setFrom]=useState(today.slice(0,7)+'-01'),[to,setTo]=useState(today),[limit,setLimit]=useState(20),[download,setDownload]=useState<{report:Report;url:string}|null>(null);
 const report=useMemo(()=>receiptReport(docs,today,from,to),[docs,today,from,to]);
 useEffect(()=>{if(!report.ok||!report.rows.length){setDownload(null);return}const url=URL.createObjectURL(new Blob([receiptCsv(report)],{type:'text/csv;charset=utf-8'}));setDownload({report,url});return()=>URL.revokeObjectURL(url)},[report]);
 const preset=(p:'MONTH'|'YEAR'|'ALL')=>{setFrom(p==='MONTH'?today.slice(0,7)+'-01':p==='YEAR'?today.slice(0,4)+'-01-01':firstReceipt||today);setTo(today);setLimit(20)};
 return <div className="treasury receipt-report"><header className="page-heading"><button className="back" aria-label="Retour" onClick={onClose}>‹</button><div><small>FACTEA SIGNATURE</small><h1>Rapport d’encaissements</h1><p>Situation au {fmt(today)} · MAD</p></div></header>
 <section className="treasury-card"><h2>Période des règlements</h2><div className="report-presets"><button onClick={()=>preset('MONTH')}>Ce mois</button><button onClick={()=>preset('YEAR')}>Cette année</button><button onClick={()=>preset('ALL')}>Tout</button></div><div className="report-dates"><label>Du<input type="date" aria-label="Début du rapport" value={from} max={today} onChange={e=>{setFrom(e.target.value);setLimit(20)}}/></label><label>Au<input type="date" aria-label="Fin du rapport" value={to} max={today} onChange={e=>{setTo(e.target.value);setLimit(20)}}/></label></div><p>Dates de règlement incluses, indépendantes de la date de facture.</p></section>
 {!report.ok?<section className="treasury-warning" role="alert"><h2>Rapport indisponible</h2><p>{report.reason}</p></section>:<>
 <section className="treasury-balance"><small>ENCAISSEMENTS ENREGISTRÉS</small><strong data-report-total>{amount(report.totalCents)}</strong><p data-report-count>{report.rows.length} règlement{report.rows.length!==1?'s':''} · {fmt(report.from)} au {fmt(report.to)}</p></section>
 <section className="treasury-card"><h2>Par mode de règlement</h2><div className="report-methods">{report.methods.filter(m=>m.count>0).map(m=><div key={m.method} data-report-method={m.method}><span>{receiptMethodLabels[m.method]} · {m.count}</span><strong>{amount(m.cents)}</strong></div>)}{!report.rows.length&&<p>Aucun règlement sur cette période.</p>}</div></section>
 <section className="treasury-card"><h2>Détail des règlements</h2>{report.rows.slice(0,limit).map(r=><div className="report-row" key={r.paymentId}><div><strong>{r.client||'Client non renseigné'}</strong><small>{r.number} · {fmt(r.date)}</small><small>{receiptMethodLabels[r.method]}</small></div><b>{amount(r.amountCents)}</b></div>)}{limit<report.rows.length&&<button className="wide treasury-main" onClick={()=>setLimit(n=>n+20)}>Afficher {Math.min(20,report.rows.length-limit)} suivants</button>}{!report.rows.length&&<p>Aucune ligne à exporter.</p>}
 {download?.report===report&&<a className="reminder-link report-download" href={download.url} download={'FACTEA-encaissements-'+report.from+'-'+report.to+'.csv'}>Télécharger le CSV</a>}<p>Export local de toutes les lignes filtrées, y compris celles non affichées. Montants en MAD, séparateur point-virgule.</p></section>
 {(report.cancelledCount>0||report.futurePaymentCount>0)&&<section className="treasury-alerts report-exclusions"><h2>Hors rapport</h2>{report.cancelledCount>0&&<p>{report.cancelledCount} facture(s) actuellement annulée(s) avec règlements dans la base.</p>}{report.futurePaymentCount>0&&<p>{report.futurePaymentCount} règlement(s) daté(s) après aujourd’hui dans la base.</p>}</section>}
 </>}<p className="treasury-note">Règlements saisis pour les factures actuellement actives. Ce rapport ne constitue ni un relevé bancaire ni un arrêté comptable historique.</p></div>
}
