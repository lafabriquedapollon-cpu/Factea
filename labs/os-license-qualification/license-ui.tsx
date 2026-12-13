import {useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {ModuleManager} from '../../src/components/ModuleManager.tsx';
import {OsHome} from '../../src/components/OsHome.tsx';
import {OsSwitcher} from '../../src/components/OsSwitcher.tsx';
import {projectOsCatalogue} from '../../src/domain/osModuleRegistry.ts';
import {defaultOsPreferences} from '../../src/domain/osPreferences.ts';
import {legacyModuleSettings} from '../../src/domain/modules.ts';
import {emptyBusinessProfile} from '../../src/domain/businessProfile.ts';
import {emptyStock} from '../../src/domain/stock.ts';
import {presentLabLicence} from './license-presentation.mjs';
import '../../src/style.css';
import './license-panel.css';

// Standalone visual fixture: no real database, no product navigation or payment.
// Reuses actual FACTEA launcher and manager, not a visual reimplementation.
const copy={
 active:['Essai actif','Votre autorisation est valide.'],subscription:['Licence active','Votre autorisation est valide.'],
 refresh:['À actualiser','La période de vérification hors ligne est terminée.'],expired:['Expirée','La durée de validité de la licence est terminée.'],
 revoked:['Révoquée','Cette autorisation a été retirée.'],unverified:['À vérifier','La licence ne peut pas être confirmée sur cet appareil.']
};
const date=n=>new Intl.DateTimeFormat('fr-MA',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Casablanca'}).format(n);
function LicenceControl({state}){
 const dialog=useRef(null),trigger=useRef(null);
 const key=state.state==='active'&&state.kind==='SUBSCRIPTION'?'subscription':state.state;
 const [label,description]=copy[key]??copy.unverified;
 return <div className="lab-license-control">
 <button ref={trigger} type="button" className="lab-license-row" onClick={()=>dialog.current.showModal()} aria-label={'Licence : '+label+'. Voir les détails'} aria-haspopup="dialog">
 <span className="lab-license-icon"><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 20 6v6c0 5-4 8-8 10-4-2-8-5-8-10V6z"/><path d="m9 12 2 2 4-4"/></svg></span><strong>Licence</strong><span className="lab-license-state" data-state={state.state}>{label}</span><span className="lab-license-chevron" aria-hidden="true">›</span>
 </button>
 <dialog ref={dialog} className="lab-license-dialog" aria-labelledby="lab-license-title" onClose={()=>trigger.current?.focus()}>
 <header><div><small>FACTEA OS</small><h2 id="lab-license-title">Votre licence</h2></div><button type="button" aria-label="Fermer les détails de licence" onClick={()=>dialog.current.close()}>×</button></header>
 <div className="lab-license-detail"><span className="lab-license-state" data-state={state.state}>{label}</span><p>{description}</p></div>
 {state.licenseUntil!==null&&<dl><div><dt>Validité de la licence</dt><dd>{date(state.licenseUntil)}</dd></div>{state.offlineUntil!==null&&<div><dt>Autorisation hors ligne</dt><dd>Jusqu’au {date(state.offlineUntil)}</dd></div>}</dl>}
 <div className="lab-license-note"><strong>Vos données restent accessibles</strong><p>Consultation, export et récupération des données existantes restent disponibles selon vos droits. Les nouvelles opérations soumises à licence peuvent être limitées.</p></div>
 <p className="lab-license-foot">Banc de qualification · aucun achat ni activation.</p>
 <button className="lab-license-close" type="button" onClick={()=>dialog.current.close()}>Fermer</button>
 </dialog></div>;
}
function Fixture({enabled,state,home}){
 const [view,setView]=useState(home?'launcher':'modules'),[prefs,setPrefs]=useState(defaultOsPreferences),[settings,setSettings]=useState(legacyModuleSettings),[stock,setStock]=useState(false),[projects,setProjects]=useState(true),[costs,setCosts]=useState(false),[contracts,setContracts]=useState(false),[host,setHost]=useState(null);
 const manager=useRef(null);
 const catalogue=projectOsCatalogue({loaded:true,activity:'CRAFT',stock,finance:settings.enabled.finance,expenses:settings.enabled.expenses,assistant:settings.enabled.assistant,projects,profitability:costs,contracts,calculatorAvailable:true});
 useLayoutEffect(()=>{
  if(!enabled||view!=='modules'||!manager.current){setHost(null);return}
  const panel=manager.current.querySelector('.r18-module-panel'),anchor=panel?.querySelector('.r18-activity-label');
  if(!panel||!anchor)throw Error('Module manager structure changed');
  const node=document.createElement('div');node.className='lab-license-slot';panel.insertBefore(node,anchor);setHost(node);return()=>node.remove();
 },[enabled,view]);
 const back=()=>setView('launcher'),manage=()=>setView('modules'),unsupported=()=>setView('modules');
 const business={version:1,profile:{...emptyBusinessProfile(),activity:'CRAFT',revision:1,stockEnabled:stock},stock:emptyStock()};
 const toggle=async(id,value)=>{if(id==='stock')setStock(value);else if(id==='projects')setProjects(value);else setSettings(s=>({...s,revision:s.revision+1,enabled:{...s.enabled,[id]:value}}))};
 return <main className={'app-shell view-'+view}><div className="dev-tag">FACTEA · DEV ISOLÉ — ne pas facturer</div>
 {view==='launcher'?<OsHome universalCreate onLibrary={unsupported} onSearch={unsupported} switcher={<OsSwitcher catalogue={catalogue} disabled={false} onOpen={unsupported} onHome={back}/>} company="FACTEA FICTIF" loaded remainingTTC={360} outstanding={2} draftCount={0} activityConfigured catalogue={catalogue} preferences={prefs} onPreferences={v=>{setPrefs(v);return true}} onOpen={unsupported} onManage={manage} onConfigure={unsupported} onCreate={unsupported} onSettings={manage} onDocuments={unsupported}/>:<div ref={manager}><ModuleManager business={business} review={{settings,ledgerRevision:0,remainingExpenseCents:0}} projects={{enabled:projects}} onBack={back} onConfigureActivity={unsupported} onToggle={toggle} onRefresh={async()=>{}} costs={costs} onToggleCosts={async v=>setCosts(v)} onOpenCosts={unsupported} contracts={contracts} onToggleContracts={async v=>setContracts(v)} onOpenContracts={unsupported}/>{host&&enabled&&createPortal(<LicenceControl state={state}/>,host)}</div>}
 </main>;
}
const root=createRoot(document.getElementById('root'));
globalThis.renderLicenceFixture=async({enabled,home=false,...inputs})=>{
 const state=await presentLabLicence(inputs);
 root.render(<Fixture key={String(home)} enabled={enabled} home={home} state={state}/>);
 return state;
};
