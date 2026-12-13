import {createHash,sign,verify} from 'node:crypto';
import {quoteLabOffer} from './billing-catalogue.mjs';
import {uuid,hash,fail} from './wire.mjs';

// Pure bounded provider rehearsal. No checkout endpoint, real provider, money,
// billing calendar, durable storage, actual subscription or license issuance.
const DOMAIN=Buffer.from('FACTEA/billing-event-lab/v1\0','ascii');
const LIMIT=128;
const exact=(x,k)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k;
const time=x=>Number.isSafeInteger(x)&&x>=0;
const positive=x=>Number.isSafeInteger(x)&&x>0;
const digest=b=>createHash('sha256').update(b).digest('hex');
const json=x=>Buffer.from(JSON.stringify(x),'utf8');
const freeze=x=>{if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x)}return x};
const keyOK=(k,type)=>k?.type===type&&k.asymmetricKeyType==='ed25519';
const kinds=['PAYMENT_CONFIRMED','PAYMENT_FAILED','CANCEL_RENEWAL','FULL_REFUND'];
function canonicalEvent(e){
 if(!exact(e,'amountMinor,currency,eventId,kind,occurredAt,orderId,quoteDigest,sequence,subjectId,subscriptionId,transactionId,version')||e.version!==1||!uuid(e.eventId)||!uuid(e.subjectId)||!uuid(e.subscriptionId)||!uuid(e.orderId)||!uuid(e.transactionId)||!positive(e.sequence)||!time(e.occurredAt)||!kinds.includes(e.kind)||!hash(e.quoteDigest)||e.currency!=='MAD'||!time(e.amountMinor))fail();
 return {version:1,eventId:e.eventId,subjectId:e.subjectId,subscriptionId:e.subscriptionId,orderId:e.orderId,transactionId:e.transactionId,sequence:e.sequence,occurredAt:e.occurredAt,kind:e.kind,currency:e.currency,amountMinor:e.amountMinor,quoteDigest:e.quoteDigest};
}
function bytes(e){return Buffer.concat([DOMAIN,json(e)])}
export function signLabBillingEvent(privateKey,event){
 if(!keyOK(privateKey,'private'))fail();const e=canonicalEvent(event);
 return json({event:e,signature:sign(null,bytes(e),privateKey).toString('hex')});
}
function read(raw,publicKey){
 if(!keyOK(publicKey,'public')||!(raw instanceof Uint8Array)||raw.byteLength<1||raw.byteLength>4096)fail();
 const b=Buffer.from(raw),x=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));
 if(!exact(x,'event,signature')||typeof x.signature!=='string'||!/^[0-9a-f]{128}$/.test(x.signature))fail();
 const event=canonicalEvent(x.event);
 if(!b.equals(json({event,signature:x.signature}))||!verify(null,bytes(event),publicKey,Buffer.from(x.signature,'hex')))fail();
 return {event,digest:digest(b)};
}
export function createLabBillingOrder({catalogue,anchor,subjectId,subscriptionId,orderId,offerId,period,startsAt,endsAt}={}){
 if(!uuid(subjectId)||!uuid(subscriptionId)||!uuid(orderId)||!time(startsAt)||!time(endsAt)||endsAt<=startsAt)fail();
 const quote=quoteLabOffer(catalogue,anchor,{offerId,period});
 // Explicit fixture interval supplied by the trusted harness; no calendar calculation.
 const order={version:1,subjectId,subscriptionId,orderId,startsAt,endsAt,quote};
 return freeze({...order,digest:digest(json(order))});
}
function initial(orders,publicKey){
 if(!Array.isArray(orders)||orders.length<1||orders.length>LIMIT||!keyOK(publicKey,'public'))fail();
 const all=structuredClone(orders);
 const {subjectId,subscriptionId}=all[0];
 if(!uuid(subjectId)||!uuid(subscriptionId))fail();
 const seen=new Set();
 for(let i=0;i<all.length;i++){
  const o=all[i],{digest:d,...body}=o;
  if(!exact(o,'digest,endsAt,orderId,quote,startsAt,subjectId,subscriptionId,version')||o.version!==1||o.subjectId!==subjectId||o.subscriptionId!==subscriptionId||!uuid(o.orderId)||seen.has(o.orderId)||!time(o.startsAt)||!time(o.endsAt)||o.endsAt<=o.startsAt||d!==digest(json(body))||o.quote?.mode!=='LAB_ONLY'||o.quote.currency!=='MAD'||!positive(o.quote.amountMinor)||!Array.isArray(o.quote.modules)||!o.quote.modules.length)fail();
  if(i&&(o.startsAt!==all[i-1].endsAt||o.quote.offerId!==all[0].quote.offerId||o.quote.period!==all[0].quote.period||JSON.stringify(o.quote.modules)!==JSON.stringify(all[0].quote.modules)))fail();
  seen.add(o.orderId);
 }
 return {orders:all,subjectId,subscriptionId,orderDigest:digest(json(all)),keyDigest:digest(publicKey.export({format:'der',type:'spki'})),sequence:0,lastTime:0,cancelled:false,records:all.map(o=>({orderId:o.orderId,status:'PENDING',transactionId:null})),events:[],transactions:new Set()};
}
function checkpoint(s){
 return freeze({version:1,subjectId:s.subjectId,subscriptionId:s.subscriptionId,orderDigest:s.orderDigest,keyDigest:s.keyDigest,sequence:s.sequence,digest:digest(json({events:s.events,records:s.records,cancelled:s.cancelled,lastTime:s.lastTime}))});
}
function apply(s,raw,key){
 const {event:e,digest:d}=read(raw,key),prior=s.events.find(x=>x.eventId===e.eventId);
 if(prior){if(prior.digest!==d)fail();return false}
 if(s.events.length>=LIMIT||e.subjectId!==s.subjectId||e.subscriptionId!==s.subscriptionId||e.sequence!==s.sequence+1||e.occurredAt<s.lastTime)fail();
 const i=s.orders.findIndex(o=>o.orderId===e.orderId);if(i<0)fail();
 const o=s.orders[i],r=s.records[i];
 if(e.quoteDigest!==o.digest)fail();
 if(e.kind==='PAYMENT_CONFIRMED'||e.kind==='PAYMENT_FAILED'){
  if(s.cancelled||!['PENDING','FAILED'].includes(r.status)||s.transactions.has(e.transactionId)||e.occurredAt<o.startsAt||e.occurredAt>=o.endsAt||(i>0&&!['PAID','REFUNDED'].includes(s.records[i-1].status)))fail();
  if(e.amountMinor!==(e.kind==='PAYMENT_CONFIRMED'?o.quote.amountMinor:0))fail();
  s.transactions.add(e.transactionId);r.status=e.kind==='PAYMENT_CONFIRMED'?'PAID':'FAILED';r.transactionId=e.transactionId;
 }else if(e.kind==='FULL_REFUND'){
  if(r.status!=='PAID'||e.transactionId!==r.transactionId||e.amountMinor!==o.quote.amountMinor)fail();
  r.status='REFUNDED';
 }else{
  if(s.cancelled||r.status!=='PAID'||e.transactionId!==r.transactionId||e.amountMinor!==0||e.occurredAt>=o.endsAt)fail();
  s.cancelled=true;
 }
 s.sequence=e.sequence;s.lastTime=e.occurredAt;s.events.push({eventId:e.eventId,digest:d});return true;
}
function replay(orders,journal,key){
 if(!Array.isArray(journal)||journal.length>LIMIT)fail();
 const s=initial(orders,key);
 for(const raw of journal)if(!apply(s,raw,key))fail();
 return s;
}
function checked(orders,journal,publicKey,approved){
 const s=replay(orders,journal,publicKey),c=checkpoint(s);
 if(!exact(approved,'digest,keyDigest,orderDigest,sequence,subjectId,subscriptionId,version')||Object.keys(c).some(k=>c[k]!==approved[k]))fail();
 return s;
}
export function labBillingGenesis(orders,publicKey){return checkpoint(initial(orders,publicKey))}
export function appendLabBillingEvent({orders,journal,publicKey,approved,raw}){
 const s=checked(orders,journal,publicKey,approved),changed=apply(s,raw,publicKey);
 return freeze({kind:changed?'APPENDED':'ALREADY_APPLIED',checkpoint:checkpoint(s)});
}
export function inspectLabBilling({orders,journal,publicKey,approved,now}){
 if(!time(now))fail();const s=checked(orders,journal,publicKey,approved);
 if(now<s.lastTime)fail();
 const index=s.orders.findIndex(o=>now>=o.startsAt&&now<o.endsAt),r=s.records[index],o=s.orders[index];
 return freeze({mode:'LAB_ONLY',cancelled:s.cancelled,records:s.records.map(x=>({...x})),paidCoverage:r?.status==='PAID'?{orderId:o.orderId,startsAt:o.startsAt,endsAt:o.endsAt,modules:[...o.quote.modules]}:null});
}

// Internal reconstruction only: never a substitute for an independently approved checkpoint.
export function reconstructLabBillingCheckpoint(orders,journal,publicKey){return checkpoint(replay(orders,journal,publicKey))}
