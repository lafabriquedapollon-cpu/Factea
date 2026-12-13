// A registered edge connection does not imply DNS publication.
// Retry only transient name resolution, bounded to the ephemeral test job.
import {lookup} from 'node:dns/promises';
import {setTimeout as delay} from 'node:timers/promises';
export async function awaitQuickTunnelDNS(origin,{lookupImpl=lookup,delayImpl=delay}={}){
 const url=new URL(origin);
 if(url.protocol!=='https:'||! /^[a-z0-9-]+\.trycloudflare\.com$/.test(url.hostname)||url.port||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('TUNNEL_ORIGIN_INVALID');
 const backoff=[1000,2000,4000,8000,8000];
 for(let i=0;i<=backoff.length;i++){
  try{const address=await lookupImpl(url.hostname,{all:true});if(!Array.isArray(address)||address.length===0)throw Object.assign(Error('DNS empty'),{code:'ENOTFOUND'});return i+1;}
  catch(e){if(!['ENOTFOUND','EAI_AGAIN'].includes(e?.code))throw e;if(i===backoff.length)throw Error('TUNNEL_DNS_NOT_READY');await delayImpl(backoff[i]);}
 }
}
