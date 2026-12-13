// E3f LAB ONLY: bounded raw webhook admission and durable observation.
// Not a production HTTP endpoint or payment authority. Event headers are unsigned.
import {DatabaseSync} from 'node:sqlite';
import {verifyChariWebhook} from './charipay-webhook.mjs';
const MAX=256*1024;
const headersAllowed=new Set(['x-chari-signature','x-chari-signature-next','x-chari-timestamp','chari-event-id','chari-event-type']);
function readHeaders(rawHeaders){
 if(!Array.isArray(rawHeaders)||rawHeaders.length%2||rawHeaders.length>128)return null;
 const map=new Map();
 for(let i=0;i<rawHeaders.length;i+=2){
  if(typeof rawHeaders[i]!=='string'||typeof rawHeaders[i+1]!=='string')return null;
  const name=rawHeaders[i].toLowerCase(),value=rawHeaders[i+1];
  if(!headersAllowed.has(name))continue;
  if(map.has(name)||value.length>256||/[\r\n,]/.test(value))return null;
  map.set(name,value);
 }
 const id=map.get('chari-event-id'),type=map.get('chari-event-type');
 if(!id||!/^[A-Za-z0-9_-]{1,128}$/.test(id)||!type||!/^[a-z][a-z0-9_.]{0,79}$/.test(type))return null;
 return map;
}
export async function boundedWebhookBytes(chunks){
 const parts=[];let total=0;
 for await(const chunk of chunks){
  if(!Buffer.isBuffer(chunk)&&!(chunk instanceof Uint8Array))throw Error('INVALID_BODY');
  total+=chunk.byteLength;if(total>MAX)throw Error('BODY_LIMIT');
  parts.push(Buffer.from(chunk));
 }
 if(total===0)throw Error('INVALID_BODY');
 return Buffer.concat(parts,total);
}
export class LabChariInbox{
 #db;
 constructor(path){
  this.#db=new DatabaseSync(path);
  try{
   this.#db.exec('PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA busy_timeout=1000; CREATE TABLE IF NOT EXISTS observation (body_digest TEXT PRIMARY KEY, event_id TEXT NOT NULL UNIQUE, event_type TEXT NOT NULL, received_ms INTEGER NOT NULL) STRICT');
  }catch(e){this.#db.close();throw e;}
 }
 close(){this.#db.close();}
 count(){return this.#db.prepare('SELECT count(*) AS n FROM observation').get().n;}
 admit({rawHeaders,raw,secret,nextSecret,now}={}){
  const h=readHeaders(rawHeaders);
  if(!h)return {status:400,kind:'REJECTED'};
  const auth=verifyChariWebhook({raw,timestamp:h.get('x-chari-timestamp'),signature:h.get('x-chari-signature'),nextSignature:h.get('x-chari-signature-next'),secret,nextSecret,now});
  if(!auth)return {status:401,kind:'REJECTED'};
  const eventId=h.get('chari-event-id'),eventType=h.get('chari-event-type');
  try{
   this.#db.exec('BEGIN IMMEDIATE');
   const byId=this.#db.prepare('SELECT body_digest,event_type FROM observation WHERE event_id=?').get(eventId);
   const byBody=this.#db.prepare('SELECT event_id,event_type FROM observation WHERE body_digest=?').get(auth.bodySha256);
   let result;
   if(byId&&(byId.body_digest!==auth.bodySha256||byId.event_type!==eventType))result={status:409,kind:'UNSIGNED_HEADER_CONFLICT'};
   else if(byBody&&byBody.event_type!==eventType)result={status:409,kind:'UNSIGNED_HEADER_CONFLICT'};
   else if(byId||byBody)result={status:200,kind:'DUPLICATE_LAB_ONLY'};
   else if(this.count()>=1024)result={status:503,kind:'INBOX_LIMIT'};
   else{
    this.#db.prepare('INSERT INTO observation VALUES (?,?,?,?)').run(auth.bodySha256,eventId,eventType,now);
    result={status:200,kind:'OBSERVED_LAB_ONLY'};
   }
   this.#db.exec('COMMIT');
   return result;
  }catch{
   try{this.#db.exec('ROLLBACK')}catch{}
   return {status:503,kind:'INBOX_UNAVAILABLE'};
  }
 }
}
