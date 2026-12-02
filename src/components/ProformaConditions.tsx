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
 const[raw,setRaw]=useState<string|null>(null),display=advance.value===0?'':String(advance.value/100);
 return <input aria-label={advance.kind==='FIXED'?'Avance demandée (MAD)':'Avance demandée (%)'} type="text" inputMode="decimal" maxLength={18} value={raw??display} onFocus={()=>setRaw(display)} onBlur={()=>setRaw(null)} onChange={e=>{const next=parseAdvanceInput(e.target.value);if(next===null)return;setRaw(e.target.value);onValue(next)}}/>
}
const textOptions=[{key:'delay',label:'Délai de livraison',placeholder:'Ex. 15 jours après avance'},{key:'validity',label:'Validité',placeholder:'Ex. 30 jours'},{key:'remark',label:'Remarques',placeholder:'Conditions convenues avec le client…'}] as const;
export function ProformaConditions({document:d,onChange}:{document:CommercialDocument;onChange:(t:ProformaTerms)=>void}){
 const terms=d.proformaTerms??{},advance=terms.advance,patch=(p:Partial<ProformaTerms>)=>onChange({...terms,...p}),locked=d.status!=='DRAFT';
 const toggle=(key:keyof ProformaTerms,checked:boolean)=>{
  if(locked)return;
  if(checked){if(key==='advance')patch({advance:{kind:'PERCENT',value:0}});else patch({[key]:''})}
  else {const next={...terms};delete next[key];onChange(next)}
 };
 let summary:ReturnType<typeof proformaAdvanceSummary>|null=null,error='';try{summary=proformaAdvanceSummary(d)}catch(e){error=e instanceof Error?e.message:String(e)}
 const hasAdvance=!!advance&&advance.value>0;
 if(locked&&!hasAdvance&&!textOptions.some(o=>terms[o.key]?.trim()))return null;
 return <section className="proforma-conditions" aria-label="Conditions commerciales"><h2>Conditions commerciales</h2>{!locked&&<p className="muted">Cochez uniquement les conditions utiles. L’avance est une demande, pas un paiement.</p>}
 {(!locked||hasAdvance)&&<div className="proforma-option">
 {!locked&&<label className="proforma-toggle"><input type="checkbox" checked={!!advance} onChange={e=>toggle('advance',e.target.checked)}/>Avance demandée</label>}
 {advance&&(!locked||hasAdvance)&&<div className="proforma-option-fields">
 <label>Type d’avance<select aria-label="Type d’avance" value={advance.kind} onChange={e=>{const kind=e.target.value;if(kind==='FIXED'||kind==='PERCENT')patch({advance:{kind,value:0}})}}><option value="FIXED">Montant fixe (MAD)</option><option value="PERCENT">Pourcentage (%)</option></select></label>
 <label>{advance.kind==='FIXED'?'Avance demandée (MAD)':'Avance demandée (%)'}<AdvanceInput key={advance.kind} advance={advance} onValue={value=>patch({advance:{kind:advance.kind,value}})}/></label>
 {error?<p role="alert" className="proforma-error">{error}</p>:hasAdvance&&summary&&<div className="proforma-forecast" aria-live="polite"><div><span>Avance demandée</span><strong>{money(summary.advanceCents!/100)}</strong></div><div><span>Solde prévisionnel</span><strong>{money(summary.remainingCents!/100)}</strong></div></div>}
 </div>}</div>}
 {textOptions.map(({key,label,placeholder})=>{
 const active=terms[key]!==undefined;if(locked&&!terms[key]?.trim())return null;
 return <div key={key} className="proforma-option">{!locked&&<label className="proforma-toggle"><input type="checkbox" checked={active} onChange={e=>toggle(key,e.target.checked)}/>{label}</label>}
 {active&&<div className="proforma-option-fields"><label>{label}{key==='remark'?<textarea aria-label="Remarques proforma" maxLength={PROFORMA_LIMITS[key]} rows={3} placeholder={placeholder} value={terms[key]} onChange={e=>patch({[key]:e.target.value})}/>:<input aria-label={label} maxLength={PROFORMA_LIMITS[key]} placeholder={placeholder} value={terms[key]} onChange={e=>patch({[key]:e.target.value})}/>}</label></div>}
 </div>})}
 </section>
}
