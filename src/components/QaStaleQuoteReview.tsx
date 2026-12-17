import {useRef,useState} from 'react';
import type {QaQuoteReview,QaStaleQuote} from '../data/qaStaleQuote.ts';
export function QaStaleQuoteReview({transfer,id,revision,validated}:{transfer:QaStaleQuote;id:string;revision:number;validated:boolean}){
 const [review,setReview]=useState<QaQuoteReview|null>(null),[ack,setAck]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const lock=useRef(false);
 const run=async(fn:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');
  try{await fn()}catch(e){
   const m=e instanceof Error?e.message:String(e);
   setError(m.includes('SC_TRANSFER_STALE')||m.includes('Revue devis obsolète')?'Revue périmée : aucun devis créé.':m);
  }finally{lock.current=false;setBusy(false)}
 };
 const prepare=()=>void run(async()=>{setReview(null);setAck(false);setReview(await transfer.prepare(id,revision))});
 const confirm=()=>void run(async()=>{if(!review||!ack)return;await transfer.confirm(review);setNotice('Devis fictif créé en QA.');setReview(null)});
 return <section data-pes-quote-review aria-label="Transfert de recette QA"><p>Transfert de recette uniquement, client et devis fictifs.</p>
 <button disabled={busy||!validated} onClick={prepare}>Préparer le devis QA</button>
 {review&&<><dl><dt>Révision revue</dt><dd data-pes-reviewed-revision>{review.revision}</dd><dt>Prix issu de la simulation HT</dt><dd data-pes-reviewed-price>{review.review.plan.lines[0].unitPriceHT}</dd></dl>
 <label><input type="checkbox" checked={ack} disabled={busy} onChange={e=>setAck(e.target.checked)}/> Confirmer la revue du devis fictif</label>
 <button disabled={busy||!ack} onClick={confirm}>Créer le devis QA depuis cette revue</button></>}
 {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}</section>;
}
