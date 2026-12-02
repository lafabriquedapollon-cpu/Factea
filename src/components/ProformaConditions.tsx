import{useState}from'react';
import type{CommercialDocument,ProformaTerms,ProformaAdvance}from '../domain/types.ts';
import{proformaAdvanceSummary,PROFORMA_LIMITS}from '../domain/proforma.ts';
import{money}from './History.tsx';
/** Decimal input uses exact cents/basis points; no floating-point rounding or implicit receipts. */
export function parseAdvanceInput(raw:string):number|null{
 const s=raw.replace(',','.');if(!/^\d*(?:\.\d{0,2})?$/.test(s))return null;
 const [whole='',fraction='']=s.split('.');const n=BigInt(whole||'0')*100n+BigInt((fraction+'00').slice(0,2));return n<=BigInt(Number.MAX_SAFE_INTEGER)?Number(n):null
}
function AdvanceInput({advance,onValue}:{advance:ProformaAdvance;onValue:(n:number)=>void}){
 const[raw,setRaw]=useState<string|null>(null);
 return <input aria-label={advance.kind==='FIXED'?'Avance demandée (MAD)':'Avance demandée (%)'} type="text" inputMode="decimal" maxLength={18} value={raw??String(advance.value/100)} onFocus={()=>setRaw(String(advance.value/100))} onBlur={()=>setRaw(null)} onChange={e=>{const next=parseAdvanceInput(e.target.value);if(next===null)return;setRaw(e.target.value);onValue(next)}}/>
}
export function ProformaConditions({document:d,onChange}:{document:CommercialDocument;onChange:(t:ProformaTerms)=>void}){
 const terms=d.proformaTerms??{},advance=terms.advance,patch=(p:Partial<ProformaTerms>)=>onChange({...terms,...p});
 let summary:ReturnType<typeof proformaAdvanceSummary>|null=null,error='';try{summary=proformaAdvanceSummary(d)}catch(e){error=e instanceof Error?e.message:String(e)}
 return <section className="proforma-conditions" aria-label="Conditions commerciales"><h2>Conditions commerciales</h2><p className="muted">Facultatives. L’avance est une demande, pas un paiement.</p>
 <label>Type d’avance<select aria-label="Type d’avance" value={advance?.kind??'NONE'} onChange={e=>{const kind=e.target.value;if(kind==='NONE'){const {advance:_old,...rest}=terms;onChange(rest)}else if(kind==='FIXED'||kind==='PERCENT')patch({advance:{kind,value:0}})}}><option value="NONE">Aucune avance</option><option value="FIXED">Montant fixe (MAD)</option><option value="PERCENT">Pourcentage (%)</option></select></label>
 {advance&&<><label>{advance.kind==='FIXED'?'Avance demandée (MAD)':'Avance demandée (%)'}<AdvanceInput key={advance.kind} advance={advance} onValue={value=>patch({advance:{kind:advance.kind,value}})}/></label>{error?<p role="alert" className="proforma-error">{error}</p>:summary&&<div className="proforma-forecast" aria-live="polite"><div><span>Avance demandée</span><strong>{money(summary.advanceCents!/100)}</strong></div><div><span>Solde prévisionnel</span><strong>{money(summary.remainingCents!/100)}</strong></div></div>}</>}
 <label>Délai de livraison<input aria-label="Délai de livraison" maxLength={PROFORMA_LIMITS.delay} placeholder="Ex. 15 jours après avance" value={terms.delay??''} onChange={e=>patch({delay:e.target.value})}/></label>
 <label>Validité<input aria-label="Validité" maxLength={PROFORMA_LIMITS.validity} placeholder="Ex. 30 jours" value={terms.validity??''} onChange={e=>patch({validity:e.target.value})}/></label>
 <label>Remarques<textarea aria-label="Remarques proforma" maxLength={PROFORMA_LIMITS.remark} rows={3} placeholder="Conditions convenues avec le client…" value={terms.remark??''} onChange={e=>patch({remark:e.target.value})}/></label>
 </section>
}
