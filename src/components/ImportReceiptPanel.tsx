import {useRef,useState} from 'react';
import type {CatalogItem} from '../domain/types.ts';
import {reviewImport,IMPORT_LINE_LIMIT,type ImportReceipt,type ImportLine} from '../domain/importReceipt.ts';

const line=():ImportLine=>({id:'',quantity:'',unitPrice:''});
const money=(minor:string)=>new Intl.NumberFormat('fr-MA',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(minor)/100)+' MAD';

export function ImportReceiptPanel({items,onSave,onClose}:{items:readonly CatalogItem[];onSave:(command:ImportReceipt)=>Promise<void>;onClose:()=>void}){
 const [lines,setLines]=useState([line(),line()]),[reference,setReference]=useState(''),[fees,setFees]=useState('0');
 const [review,setReview]=useState<ReturnType<typeof reviewImport>|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false);
 const command:ImportReceipt={kind:'IMPORT_RECEIPT',reference,fees,lines};
 const change=()=>{setReview(null);setError('');setNotice('')};
 const update=(at:number,patch:Partial<ImportLine>)=>{change();setLines(prev=>prev.map((x,i)=>i===at?{...x,...patch}:x))};
 const invalid=(e:unknown)=>setError(e instanceof Error?e.message:String(e));
 const preview=()=>{setError('');setNotice('');setReview(null);try{setReview(reviewImport(command))}catch(e){invalid(e)}};
 const save=async()=>{
  if(!review||lock.current)return;
  lock.current=true;setBusy(true);setError('');
  try{await onSave(command);setReview(null);setLines([line(),line()]);setReference('');setFees('0');setNotice('Réception import enregistrée : '+review.reference+'.')}
  catch(e){setReview(null);invalid(e)}finally{lock.current=false;setBusy(false)}
 };
 return <section className="panel stock-form" aria-label="Réception import multiarticles">
  <h2>Réception import multiarticles</h2>
  <p>Recette QA · Achats HT et frais directs. Aucun document fiscal émis.</p>
  <label>Référence achat<input maxLength={60} disabled={busy} value={reference} onChange={e=>{change();setReference(e.target.value)}}/></label>
  {lines.map((x,i)=><fieldset key={i} disabled={busy}><legend>Ligne {i+1}</legend>
   <label>Article {i+1}<select aria-label={'Article '+(i+1)} value={x.id} onChange={e=>update(i,{id:e.target.value})}>
    <option value="">Choisir un article</option>{items.map(v=><option value={v.id} key={v.id}>{v.designation} · {v.unit}</option>)}
   </select></label>
   <label>Quantité {i+1}<input inputMode="numeric" value={x.quantity} onChange={e=>update(i,{quantity:e.target.value})}/></label>
   <label>Prix HT {i+1}<input inputMode="decimal" value={x.unitPrice} onChange={e=>update(i,{unitPrice:e.target.value})}/></label>
   {lines.length>2&&<button type="button" onClick={()=>{change();setLines(prev=>prev.filter((_,n)=>n!==i))}}>Retirer la ligne {i+1}</button>}
  </fieldset>)}
  <label>Frais communs HT<input inputMode="decimal" disabled={busy} value={fees} onChange={e=>{change();setFees(e.target.value)}}/></label>
  <button disabled={busy||lines.length>=Math.min(IMPORT_LINE_LIMIT,items.length)} onClick={()=>{change();setLines(prev=>[...prev,line()])}}>Ajouter une ligne</button>
  <button disabled={busy} onClick={preview}>Vérifier la réception</button>
  {review&&<section aria-label="Ventilation des frais"><p>Achats HT : {money(review.costs.goodsMinor)}</p><p>Frais HT : {money(review.costs.feesMinor)}</p><p>Coût total HT : {money(review.costs.totalMinor)}</p>
   <ol>{review.costs.items.map(x=><li key={x.id}>{items.find(i=>i.id===x.id)?.designation} : frais {money(x.feesMinor)}, coût unitaire {money(x.unitMinor)}</li>)}</ol>
   <button className="primary" disabled={busy} onClick={()=>void save()}>Confirmer la réception</button>
  </section>}
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  <button disabled={busy} onClick={()=>{if(!reference&&!lines.some(x=>x.id||x.quantity||x.unitPrice)||confirm('Abandonner la réception non enregistrée ?'))onClose()}}>Retour au stock</button>
 </section>;
}
