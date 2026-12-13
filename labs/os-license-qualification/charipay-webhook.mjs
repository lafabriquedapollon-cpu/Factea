// E3a LAB only — transport authentication, not payment authorization.
// Contract: https://charipay.ma/fr/api-docs and /fr/developpeurs
import {createHmac,createHash,timingSafeEqual} from 'node:crypto';

export const CHARI_SANDBOX_ORIGIN='https://api-psp.charipay.ma';
export const CHARI_MAX_SKEW_MS=300_000;
const MAX_BODY=256*1024;

// Local restriction, not a claim that every such key is valid at the provider.
// No HTTP operation in this module.
export function sandboxKeyAllowed(key){
 return typeof key==='string' && /^chari_sk_test_[A-Za-z0-9_-]+$/.test(key);
}
function signatureMatches(raw,timestamp,signature,secret){
 if(typeof secret!=='string'||secret.length===0||typeof signature!=='string'||!/^[a-f0-9]{64}$/.test(signature))return false;
 const expected=createHmac('sha256',secret).update(timestamp+'.','ascii').update(raw).digest();
 return timingSafeEqual(expected,Buffer.from(signature,'hex'));
}
// HTTP adapter must reject duplicate headers, enforce the body limit before buffering,
// and supply trusted server time. Event id/type headers are NOT authenticated by this HMAC.
// Output is evidence of transport authenticity only; it cannot authorize any grant.
export function verifyChariWebhook({raw,timestamp,signature,nextSignature,secret,nextSecret,now}={}){
 if(!Buffer.isBuffer(raw)||raw.length===0||raw.length>MAX_BODY)return null;
 if(typeof timestamp!=='string'||! /^(0|[1-9][0-9]{0,15})$/.test(timestamp))return null;
 const time=Number(timestamp);
 if(!Number.isSafeInteger(time)||!Number.isSafeInteger(now)||now<0||Math.abs(now-time)>CHARI_MAX_SKEW_MS)return null;
 const current=signatureMatches(raw,timestamp,signature,secret);
 const next=signatureMatches(raw,timestamp,nextSignature,nextSecret);
 if(!current&&!next)return null;
 return Object.freeze({kind:'AUTHENTICATED_TRANSPORT_LAB_ONLY',bodySha256:createHash('sha256').update(raw).digest('hex'),timestampMs:time});
}
