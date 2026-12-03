import type{CommercialDocument}from '../domain/types.ts';
import type{PresentationOptions}from '../domain/presentation.ts';
export function PresentationPanel({document:d,value,onChange,onApply,onReset,error,busy}:{document:CommercialDocument;value:PresentationOptions;onChange:(v:PresentationOptions)=>void;onApply:()=>void;onReset:()=>void;error:string;busy:boolean}){
 const patch=(v:Partial<PresentationOptions>)=>onChange({...value,...v}),identity=d.issuerSnapshot?.identity;
 return <section aria-label="Personnaliser la copie PDF" className="recipient-card"><h2>Modifier la présentation</h2><p>Copie PDF temporaire. Le document enregistré et ses données comptables restent inchangés.</p><fieldset disabled={busy}>
 <label className="check"><input type="checkbox" checked={value.observations} onChange={e=>patch({observations:e.target.checked})}/>Afficher les observations</label>
 {value.observations&&<label>Observations<textarea aria-label="Observations" rows={4} maxLength={1000} value={value.text} onChange={e=>patch({text:e.target.value})} placeholder="Instructions de livraison, remarque…"/></label>}
 <label className="check"><input type="checkbox" disabled={!identity?.bankName?.trim()} checked={value.bank} onChange={e=>patch({bank:e.target.checked})}/>Ajouter le nom de la banque</label>
 <label className="check"><input type="checkbox" disabled={!identity?.rib?.trim()} checked={value.rib} onChange={e=>patch({rib:e.target.checked})}/>Ajouter le RIB</label>
 <label className="check"><input type="checkbox" disabled={!identity?.ice?.trim()} checked={value.ice} onChange={e=>patch({ice:e.target.checked})}/>Ajouter l’ICE</label>
 <small>Coordonnées issues de l’identité historique, si disponibles. Les mentions légales existantes sont conservées.</small>
 <label>Position des observations<select value={value.position} onChange={e=>patch({position:e.target.value==='above'?'above':'below'})}><option value="above">Au-dessus du tableau</option><option value="below">En dessous du tableau</option></select></label>
 <label className="check"><input type="checkbox" checked={value.hideDate} onChange={e=>patch({hideDate:e.target.checked})}/>Laisser la date vide</label>{d.type==='FACTURE'&&<small>Le champ Date reste visible et libre sur la copie NON FISCALE. La facture officielle reste datée ; compléter cette copie à la main ne la rend pas justificative.</small>}
 </fieldset>{error&&<p role="alert">{error}</p>}<button className="primary wide" disabled={busy} onClick={onApply}>Générer la copie PDF</button><button className="wide" disabled={busy} onClick={onReset}>Revenir au document d'origine</button></section>
}
