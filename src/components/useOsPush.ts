import {useEffect,useRef,useState} from 'react';
import {readOsAgendaLab} from '../data/archiveRepository.ts';
import {pushConfig,parsePushPublicKey,type PushConfig} from '../data/osPushConfig.ts';
import {createPushCapability,createPushPilotApi,isPushCapability,readPushCredential,writePushCredential,PushApiError,PUSH_LOCAL_KEY,type PushCredential} from '../domain/osPushClient.ts';
import {projectPushSchedule} from '../domain/osPushSchedule.ts';
const LOCK='factea-os04h-push-pilot',ENDPOINT_KEY='factea-os04h-push-endpoint-sha256';
type State='OFF'|'ON'|'SYNC'|'PENDING'|'UNSUPPORTED'|'ACTIVATE';
const civilToday=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Casablanca',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day};
const endpointHash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
const supported=()=>typeof navigator!=='undefined'&&!!navigator.locks&&typeof Notification!=='undefined'&&'serviceWorker'in navigator&&'PushManager'in window;
const registered=async()=>{const r=await navigator.serviceWorker.getRegistration('/');if(!r?.active||r.scope!==location.origin+'/'||!r.pushManager)throw Error('PUSH_REGISTRATION');return r};
const getCredential=(c:PushConfig)=>readPushCredential(localStorage,c.origin);
const put=(c:PushCredential)=>writePushCredential(localStorage,c);
const keyMatches=(s:PushSubscription,c:PushConfig)=>{const key=s.options.applicationServerKey,expected=parsePushPublicKey(c.publicKey);return !!key&&!!expected&&new Uint8Array(key).length===expected.length&&new Uint8Array(key).every((x,i)=>x===expected[i])};
const safeMessage=(e:unknown)=>e instanceof PushApiError&&e.code==='UNAUTHORIZED'?'Enrôlement à vérifier. Utilisez votre invitation ou contactez le gestionnaire.':e instanceof PushApiError&&e.code==='CONFLICT'?'Programme modifié. Actualisez avant de continuer.':'Synchronisation non confirmée. Les rappels locaux restent disponibles.';
async function plan(name:string){const p=projectPushSchedule(await readOsAgendaLab(name,civilToday()),true);if(!p)throw Error('PUSH_PLAN');return p}
async function removeBrowserSubscription(){
 const r=await registered(),s=await r.pushManager.getSubscription();
 if(s&&!await s.unsubscribe())throw Error('PUSH_UNSUBSCRIBE');
}
/** Restore must not silently reuse a previous opt-in. Local restore remains possible offline. */
export async function pausePushForRestore(name:string){
 const c=pushConfig(name);if(!c)return;
 const existing=getCredential(c);if(!existing)return;
 if(!supported()){put({...existing,intent:'OFF'});return}
 await navigator.locks.request(LOCK,async()=>{
  const cred=getCredential(c);if(!cred)return;
  put({...cred,intent:'OFF'});
  try{await removeBrowserSubscription()}catch{}
  try{const api=createPushPilotApi(c.origin,cred.token);await api.revoke(await api.status())}catch{}
  window.dispatchEvent(new Event('factea-push-changed'));
 });
}
export function useOsPush(name:string,ready:boolean,refreshSignal:boolean){
 const config=ready?pushConfig(name):null;
 const [state,setState]=useState<State>('OFF'),[message,setMessage]=useState(''),[registration,setRegistration]=useState<ServiceWorkerRegistration|null>(null),[hasCredential,setHasCredential]=useState(false),[days,setDays]=useState(0);
 const running=useRef(false),queued=useRef(false),revoked=useRef(false);
 const publish=(s:State,m='',count=0)=>{setState(s);setMessage(m);setDays(count)};
 const sync=async()=>{
  if(!config||!supported()||document.visibilityState!=='visible')return;
  if(running.current){queued.current=true;return}
  running.current=true;
  try{
   await navigator.locks.request(LOCK,async()=>{
    let cred=getCredential(config);setHasCredential(!!cred);
    if(!cred){publish('OFF');return}
    if(cred.intent==='OFF'&&revoked.current){publish('OFF');return}
    publish('SYNC');
    const r=await registered();setRegistration(r);
    const api=createPushPilotApi(config.origin,cred.token);
    const sub=await r.pushManager.getSubscription();
    if(cred.intent==='ON'&&(Notification.permission!=='granted'||!sub||!keyMatches(sub,config)||localStorage.getItem(ENDPOINT_KEY)!==await endpointHash(sub.endpoint))){
     cred={...cred,intent:'OFF'};put(cred);revoked.current=false;
    }
    if(cred.intent==='OFF'){
     let browserOff=true;try{await removeBrowserSubscription()}catch{browserOff=false}
     const remote=await api.revoke(await api.status());
     if(remote.active||!browserOff)throw Error('REVOCATION_UNCONFIRMED');
     revoked.current=true;publish('OFF','Notifications désactivées.');return;
    }
    const remote=await api.status();
    if(!remote.active){publish('ACTIVATE','Souscription expirée ou désactivée. Réactivez explicitement.');return}
    const schedule=await plan(name),next=await api.sync(remote,schedule);
    if(!next.active||JSON.stringify(next.days)!==JSON.stringify(schedule.days))throw Error('PUSH_SYNC_UNCONFIRMED');
    publish('ON','Programme synchronisé.',next.days.length);
   });
  }catch(e){publish('PENDING',safeMessage(e))}
  finally{running.current=false;if(queued.current){queued.current=false;void sync()}}
 };
 useEffect(()=>{
  if(!config)return;
  if(!supported()){publish('UNSUPPORTED','Notifications indisponibles sur cet appareil.');return}
  let alive=true;
  const initialize=async()=>{try{const r=await registered();if(alive)setRegistration(r)}catch{}};
  void initialize();void navigator.serviceWorker.ready.then(r=>{if(alive&&r.scope===location.origin+'/')setRegistration(r)}).catch(()=>{});
  const wake=()=>{revoked.current=false;void sync()};
  const tick=()=>{if(!revoked.current)void sync()};
  const channels=typeof BroadcastChannel==='undefined'?[]:['factea-os17-reminders:'+name,'factea-r18-modules:'+name].map(s=>new BroadcastChannel(s));
  channels.forEach(c=>c.onmessage=tick);window.addEventListener('online',wake);window.addEventListener('focus',wake);window.addEventListener('storage',wake);window.addEventListener('factea-push-changed',wake);document.addEventListener('visibilitychange',wake);
  const timer=window.setInterval(tick,60000);void sync();
  return()=>{alive=false;clearInterval(timer);channels.forEach(c=>c.close());window.removeEventListener('online',wake);window.removeEventListener('focus',wake);window.removeEventListener('storage',wake);window.removeEventListener('factea-push-changed',wake);document.removeEventListener('visibilitychange',wake)};
 },[name,config?.origin,config?.publicKey]);
 useEffect(()=>{if(!refreshSignal)void sync()},[refreshSignal,config?.origin]);
 const activate=(invite:string)=>{
  if(!config||!registration||!supported()||running.current)return;
  let cred:PushCredential|null;try{cred=getCredential(config);if(!cred&&!isPushCapability(invite)){publish('ACTIVATE','Invitation valide requise.');return}}catch(e){publish('PENDING',safeMessage(e));return}
  const key=parsePushPublicKey(config.publicKey);if(!key)return;
  running.current=true;publish('SYNC');revoked.current=false;
  // Called directly from an explicit user click, before any await (WebKit user gesture).
  let pending:Promise<PushSubscription>;
  try{pending=registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key})}catch(e){running.current=false;publish('PENDING',safeMessage(e));return}
  void (async()=>{
   try{
    const sub=await pending;if(!keyMatches(sub,config))throw Error('PUSH_KEY');
    await navigator.locks.request(LOCK,async()=>{
     const current=getCredential(config),candidate=current??{version:1 as const,origin:config.origin,token:createPushCapability(),intent:'OFF' as const};
     const api=createPushPilotApi(config.origin,candidate.token),schedule=await plan(name),fingerprint=await endpointHash(sub.endpoint);
     let remote;
     try{remote=await api.status()}catch(e){if(!(e instanceof PushApiError&&e.code==='UNAUTHORIZED'&&isPushCapability(invite)))throw e}
     if(remote?.active&&localStorage.getItem(ENDPOINT_KEY)!==fingerprint)remote=await api.revoke(remote);
     // Persist capability and intent before mutation, including lost-response cases.
     put({...candidate,intent:'ON'});localStorage.setItem(ENDPOINT_KEY,fingerprint);setHasCredential(true);
     const result=remote?(remote.active?await api.sync(remote,schedule):await api.reactivate(remote,sub.endpoint,schedule)):await api.enroll(invite,sub.endpoint,schedule);
     if(!result.active||JSON.stringify(result.days)!==JSON.stringify(schedule.days))throw Error('PUSH_ACTIVATION_UNCONFIRMED');
     publish('ON','Programme synchronisé.',result.days.length);
    });
   }catch(e){publish('PENDING',Notification.permission==='denied'?'Autorisation refusée. Vérifiez les réglages de l’iPhone.':safeMessage(e))}
   finally{running.current=false;if(queued.current){queued.current=false;void sync()}}
  })();
 };
 const disable=()=>{
  if(!config||!supported()||running.current)return;
  running.current=true;revoked.current=false;publish('SYNC');
  void (async()=>{try{await navigator.locks.request(LOCK,async()=>{
   const cred=getCredential(config);if(!cred){await removeBrowserSubscription();publish('OFF');return}
   put({...cred,intent:'OFF'});let browserOff=true;try{await removeBrowserSubscription()}catch{browserOff=false}
   const api=createPushPilotApi(config.origin,cred.token),remote=await api.revoke(await api.status());
   if(remote.active||!browserOff)throw Error('REVOCATION_UNCONFIRMED');
   revoked.current=true;publish('OFF','Notifications désactivées.');
  })}catch(e){publish('PENDING','Désactivation locale demandée ; révocation distante non confirmée. Reconnectez-vous.')}finally{running.current=false;if(queued.current){queued.current=false;void sync()}}})();
 };
 return {enabled:!!config,state,message,days,hasCredential,canActivate:!!registration&&state!=='SYNC'&&state!=='ON'&&state!=='UNSUPPORTED',activate,disable,sync};
}
export type OsPushController=ReturnType<typeof useOsPush>;
