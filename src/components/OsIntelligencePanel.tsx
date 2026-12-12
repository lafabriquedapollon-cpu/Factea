import './OsIntelligencePanel.css';
import {useEffect,useRef,useState} from 'react';
import {readOsBusinessIntelligence,loadOsInsightPreferences,updateOsInsightPreferences,resetCorruptOsInsightPreferences} from '../data/osIntelligenceStore.ts';
import {contextualizeOsInsights,type BusinessAgenda,type SummaryPeriod,type SummaryMetricId} from '../domain/osBusinessSummary.ts';
import type {LocalIntelligence,PreferenceRead} from '../domain/osInsightPreferences.ts';
import type {InsightRules,Insight} from '../domain/osIntelligence.ts';
import {decimalMad} from '../domain/managementReport.ts';
const periods=[['TODAY','Jour'],['MONTH','Mois'],['YEAR','Année']] as const;
const labels:Record<SummaryMetricId,string>={RECEIPTS:'Encaissements',RECEIVABLES:'Impayés',OVERDUE:'Factures en retard',EXPENSES:'Dépenses',SUPPLIER_DUE:'Reste à régler',CASH_DIFFERENCE:'Écart des flux'};
const priorities:Record<Insight['priority'],string>={OVERDUE:'En retard',TODAY:'Aujourd’hui',UPCOMING:'À venir',REVIEW:'À vérifier'};
const money=(n:number)=>decimalMad(n)+' MAD';
export function OsIntelligencePanel({name,period,onPeriod,onAgenda,onFinance}:{name:string;period:SummaryPeriod|null;onPeriod:(p:SummaryPeriod)=>void;onAgenda:()=>void;onFinance:()=>void}){
 const [data,setData]=useState<LocalIntelligence<BusinessAgenda>|null>(null),[refresh,setRefresh]=useState(0);
 const [prefs,setPrefs]=useState<PreferenceRead|null>(null),[draft,setDraft]=useState<InsightRules|null>(null),[message,setMessage]=useState(''),[saving,setSaving]=useState(false),[confirmReset,setConfirmReset]=useState(false);
 const alive=useRef(false),lock=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 useEffect(()=>{let current=true;setData(null);if(period)void readOsBusinessIntelligence(name,period).then(r=>{if(current)setData(r)});return()=>{current=false}},[name,period,refresh]);
 const review=()=>{const r=loadOsInsightPreferences(name);setPrefs(r);setDraft(r.status==='READY'?r.value.rules:null);setConfirmReset(false);setMessage('')};
 const save=async(reset=false)=>{if(lock.current)return;lock.current=true;setSaving(true);setMessage('');setData(null);
 try{const r=reset?await resetCorruptOsInsightPreferences(name,confirmReset):prefs?.status==='READY'&&draft?await updateOsInsightPreferences(name,prefs.value,draft):{status:'UNAVAILABLE' as const};
 if(!alive.current)return;
 if(r.status==='READY'){setPrefs(r);setDraft(r.value.rules);setConfirmReset(false);setMessage('Préférences locales enregistrées.')}
 else{review();setMessage('Préférences non enregistrées : '+r.status+'. Vérifiez les valeurs et réessayez.')}
 }finally{lock.current=false;if(alive.current){setSaving(false);setRefresh(x=>x+1)}}};
 const edit=(patch:Partial<InsightRules>)=>{setDraft(d=>d?{...d,...patch}:d);setMessage('')};
 const ready=data?.status==='READY'&&data.agenda.summary.assistantEnabled?data:null;
 let guided:ReturnType<typeof contextualizeOsInsights>|null=null;
 if(ready)try{guided=contextualizeOsInsights(ready.agenda,ready.result)}catch{guided=null}
 const summary=ready?.agenda.summary;
 return <section className="treasury-card" data-os-intelligence><h2>Synthèse locale</h2><p className="smart-note">Vos flux enregistrés et vos échéances, sans estimation ni transfert externe.</p>
 <div className="smart-shortcuts os05-periods" role="group" aria-label="Période de synthèse">{periods.map(([p,label])=><button key={p} aria-pressed={period===p} disabled={saving} onClick={()=>onPeriod(p)}>{label}</button>)}</div>
 {period&&<>{!data?<p role="status">Lecture locale…</p>:!ready||!summary||!guided?<p role="alert" className="treasury-warning">Synthèse indisponible. Vérifiez les préférences et les modules, puis actualisez.</p>:<>
 <p data-os-summary-period>Du {summary.from} au {summary.to} · situation au {summary.today}</p>
 {(['PERIOD','CURRENT'] as const).map(scope=><div className="os05-metrics" key={scope}><h3>{scope==='PERIOD'?'Flux de la période':'Situation actuelle'}</h3>{summary.metrics.filter(m=>m.scope===scope).map(m=><div key={m.id} className="smart-result" data-os-metric={m.id}><small>{labels[m.id]}</small><strong>{m.status==='READY'?money(m.cents):m.status==='DISABLED'?'Module désactivé':'Donnée indisponible'}</strong><small>{m.basis} Source : {m.source}.</small></div>)}</div>)}
 {summary.warnings.length>0&&<details><summary>Sources : {summary.warnings.length} point(s) à vérifier</summary>{summary.warnings.map(w=><p key={w.source+w.code}>{w.source} · {w.code}</p>)}</details>}
 <h3>Alertes contextuelles</h3><p data-os-alert-total>{ready.result.total} signalement(s)</p><div className="smart-shortcuts">{Object.entries(ready.result.counts).map(([k,n])=><div className="smart-result" key={k}><small>{priorities[k as Insight['priority']]}</small><strong>{n}</strong></div>)}</div>
 {ready.result.finance!=='READY'&&<p className="smart-note">Alertes financières indisponibles.</p>}
 {ready.result.truncated&&<p className="smart-note">50 premiers signalements affichés.</p>}
 {guided.map(g=><div className="smart-result" key={g.target.kind+':'+g.target.id}><strong>{g.label} · {g.title}</strong><small>{priorities[g.priority]}{g.dueDate?' · '+g.dueDate:''}{g.remainingCents!==undefined?' · '+money(g.remainingCents):''}</small><small>{g.basis}</small><button disabled={saving} onClick={g.action==='OPEN_AGENDA'?onAgenda:onFinance}>{g.action==='OPEN_AGENDA'?'Ouvrir l’agenda':'Ouvrir les échéances'}</button></div>)}
 </>}<button className="wide" disabled={saving} onClick={()=>setRefresh(x=>x+1)}>Actualiser la synthèse</button></>}
 <details onToggle={e=>{if(e.currentTarget.open&&!prefs)review()}}><summary>Préférences des alertes</summary>
 <p className="smart-note">Enregistrées uniquement sur cet appareil ; exclues des copies V16.</p>
 {prefs?.status==='READY'&&draft?<fieldset className="os05-preferences" disabled={saving}><label className="smart-confirm"><input type="checkbox" checked={draft.reminders} onChange={e=>edit({reminders:e.target.checked})}/><span>Rappels ouverts</span></label><label className="smart-confirm"><input type="checkbox" checked={draft.receivables} onChange={e=>edit({receivables:e.target.checked})}/><span>Échéances clients</span></label><label className="smart-confirm"><input type="checkbox" checked={draft.missingDue} onChange={e=>edit({missingDue:e.target.checked})}/><span>Échéances absentes ou invalides</span></label><label>Horizon des alertes<select value={draft.horizon} onChange={e=>edit({horizon:Number(e.target.value) as InsightRules['horizon']})}><option value={0}>Aujourd’hui et retards</option><option value={7}>7 jours</option><option value={30}>30 jours</option></select></label><button className="primary wide" disabled={JSON.stringify(draft)===JSON.stringify(prefs.value.rules)} onClick={()=>void save()}>Enregistrer les préférences</button></fieldset>:prefs?.status==='INVALID'?<><p role="alert">Préférences locales corrompues.</p><label className="smart-confirm"><input type="checkbox" disabled={saving} checked={confirmReset} onChange={e=>setConfirmReset(e.target.checked)}/><span>Confirmer la restauration des valeurs par défaut</span></label><button disabled={!confirmReset||saving} onClick={()=>void save(true)}>Restaurer les préférences</button></>:<p>Préférences indisponibles.</p>}
 <button disabled={saving} onClick={review}>Relire les préférences</button>{message&&<p role="status">{message}</p>}</details>
 </section>
}
