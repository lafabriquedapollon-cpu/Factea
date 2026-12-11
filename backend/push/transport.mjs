import {appleEndpoint,b64} from './service.mjs';
const enc=new TextEncoder();
const json64=x=>b64(enc.encode(JSON.stringify(x)));
/** RFC 8292 ES256 using WebCrypto; empty payload, no content or data transmitted. */
export async function createAppleSender({privateJwk,publicKey,subject,fetcher=fetch,clock=Date.now}){
 if(typeof subject!=='string'||!/^mailto:[^\s@]+@[^\s@]+$/.test(subject))throw Error('INVALID_VAPID');
 if(privateJwk?.kty!=='EC'||privateJwk.crv!=='P-256'||typeof privateJwk.d!=='string')throw Error('INVALID_VAPID');
 const key=await crypto.subtle.importKey('jwk',privateJwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const pub=await crypto.subtle.importKey('jwk',{kty:'EC',crv:'P-256',x:privateJwk.x,y:privateJwk.y,ext:true},{name:'ECDSA',namedCurve:'P-256'},true,['verify']);
 if(b64(await crypto.subtle.exportKey('raw',pub))!==publicKey)throw Error('INVALID_VAPID');
 // Verify private/public correspondence (do not rely on JWK import to validate d against x/y).
 const proof=enc.encode('factea-vapid-key-check');
 const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,proof);
 if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},pub,sig,proof))throw Error('INVALID_VAPID');
 return async raw=>{
  const u=appleEndpoint(raw);
  const jwt=json64({typ:'JWT',alg:'ES256'})+'.'+json64({aud:u.origin,exp:Math.floor(clock()/1000)+3600,sub:subject});
  const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,enc.encode(jwt));
  const result=await fetcher(u.href,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),headers:{Authorization:'vapid t='+jwt+'.'+b64(sig)+', k='+publicKey,TTL:'0',Urgency:'normal'},body:new Uint8Array(0)});
  // No provider body or credentials returned/logged.
  if(result.body)await result.body.cancel();
  // Workers supports manual/follow only. Never follow or expose Location.
  if(result.status>=300&&result.status<400)throw Error('PUSH_REDIRECT_REFUSED');
  return result.status;
 };
}
