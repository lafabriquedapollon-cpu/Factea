import {useEffect,useState} from 'react';
import {getQaCredit,issueQaCredit} from '../data/qaCreditReturns.ts';
import type {QaCreditReturn as Credit} from '../domain/qaCreditReturn.ts';
import type {CommercialDocument} from '../domain/types.ts';
import type {Repository} from '../data/repository.ts';
const money=(cents:number)=>(cents/100).toFixed(2);
export function QaCreditReturn({invoice,repo,onClose}:{invoice:CommercialDocument;repo:Repository;onClose:()=>void}){
 const [credit,setCredit]=useState<Credit|null>(null),[quantity,setQuantity]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(true),[consent,setConsent]=useState(false);
 useEffect(()=>{let live=true;void getQaCredit(repo,invoice.id).then(v=>{if(live)setCredit(v)}).catch(e=>{if(live)setError(String(e.message??e))}).finally(()=>{if(live)setBusy(false)});return()=>{live=false}},[repo,invoice.id]);
 const commit=async()=>{setBusy(true);setError('');try{setCredit(await issueQaCredit(repo,invoice,quantity))}catch(e){setError(e instanceof Error?e.message:String(e))}finally{setBusy(false)}};
 return <main className="treasury"><header className="page-heading"><button className="back" onClick={onClose}>Retour à la facture</button><h1>Avoir de recette QA</h1></header>
 <section className="treasury-warning"><p>Facture {invoice.number} · Données fictives uniquement. Aucun document fiscal ni remboursement.</p></section>
 <section className="treasury-card"><label>Quantité physiquement retournée<input inputMode="decimal" value={quantity} disabled={busy} onChange={e=>{setQuantity(e.target.value);setConsent(false)}}/></label>
 <label><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/> Je confirme le retour fictif</label>
 <button className="primary" disabled={busy||!consent||!quantity.trim()} onClick={()=>void commit()}>Enregistrer l’avoir QA</button>
 {error&&<p role="alert">{error}</p>}
 {credit&&<dl data-qa-credit={credit.id}><dt>Avoir QA enregistré TTC</dt><dd data-qa-credit-field="ttc">{money(credit.ttcCents)} DH</dd><dt>Créance après avoir QA</dt><dd data-qa-credit-field="receivable">{money(credit.receivableCents)} DH</dd><dt>Crédit client QA</dt><dd data-qa-credit-field="client">{money(credit.clientCreditCents)} DH</dd><dt>Coût du retour</dt><dd data-qa-credit-field="returned">{money(credit.returnedCostCents)} DH</dd></dl>}</section></main>;
}
