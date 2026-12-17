import {useRef,useState} from 'react';
import {openQaRole,QA_COMPANIES,QA_PROFILES,type QaProfile} from '../data/qaCompanyRoles.ts';
import './OsEntry.css';
type RoleSession=ReturnType<typeof openQaRole>;
export function QaCompanyRoles(){
 const session=useRef<RoleSession|null>(null),lock=useRef(false);
 const [profile,setProfile]=useState<QaProfile|null>(null),[company,setCompany]=useState(''),[rows,setRows]=useState<{id:string;name:string}[]>([]),[selected,setSelected]=useState(''),[label,setLabel]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const clear=()=>{setCompany('');setRows([]);setSelected('');setLabel('');setError('');setNotice('')};
 const run=async(fn:()=>Promise<void>)=>{
  if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');
  try{await fn()}catch(e){setError(e instanceof Error?e.message:'Accès QA refusé.')}finally{lock.current=false;setBusy(false)}
 };
 const assume=(p:QaProfile)=>{if(lock.current)return;clear();session.current=openQaRole(p);setProfile(p)};
 const open=(id:string)=>void run(async()=>{
  clear();
  // Each selection gets a fresh handle; an unsuccessful switch cannot display the previous company.
  const scope=openQaRole(profile!);session.current=scope;
  const next=await scope.select(id),contacts=await scope.contacts();
  setCompany(next);setRows(contacts);setNotice('Lecture QA autorisée.');
 });
 const rename=()=>void run(async()=>{
  await session.current!.rename(selected,label);
  setRows(await session.current!.contacts());setNotice('Contact fictif modifié.');setSelected('');setLabel('');
 });
 return <main className="os-entry"><h1>FACTEA · Droits QA DB18</h1><p>Deux profils fictifs. Ce banc n’est pas une authentification et n’ouvre aucun accès réel.</p>
 <section className="os-entry-panel"><h2>Profils de recette</h2>{QA_PROFILES.map(p=><button className="os-entry-btn" key={p} disabled={busy} aria-pressed={profile===p} onClick={()=>assume(p)}>{p}</button>)}</section>
 {profile&&<section className="os-entry-panel"><h2>Sociétés fictives</h2>{QA_COMPANIES.map(c=><button className="os-entry-btn" key={c.id} disabled={busy} onClick={()=>open(c.id)}>{c.label}</button>)}</section>}
 {company&&<section className="os-entry-panel"><h2>Contacts · {company}</h2><ul>{rows.map(c=><li key={c.id}><button className="os-entry-btn" disabled={busy} onClick={()=>{setSelected(c.id);setLabel(c.name)}}>{c.name}</button></li>)}</ul>
 {selected&&<><label>Nouveau nom fictif<input value={label} disabled={busy} onChange={e=>setLabel(e.target.value)}/></label><button className="os-entry-btn" disabled={busy} onClick={rename}>Enregistrer le contact QA</button></>}</section>}
 {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}</main>;
}
