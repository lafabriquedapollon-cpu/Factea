import {randomBytes,createHmac,timingSafeEqual} from 'node:crypto';
import {TextDecoder} from 'node:util';
import {isCompanyId} from '../../src/domain/osCompanyCatalog.ts';

// LAB ONLY. No server startup, credentials provider, enrollment or production import.
// The injected verifier is trusted server code, not a client assertion parser.
// Its contract is to consume a fresh, verified proof and return the bound identity.
const COOKIE='__Host-factea-lab';
const MAX_BODY=4096, LOGIN_LIMIT=8, WINDOW_MS=60000;
const tokenOk=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const exact=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
const fail=()=>{throw Error('REFUSED')};
function one(req,name){
 const values=[];for(let i=0;i<req.rawHeaders.length;i+=2)if(req.rawHeaders[i].toLowerCase()===name)values.push(req.rawHeaders[i+1]);
 if(values.length>1)fail();return values[0];
}
function cookie(req){
 const v=one(req,'cookie');
 // Dedicated origin; only this cookie is admitted, no competing bearer source.
 const m=typeof v==='string'&&/^__Host-factea-lab=([0-9a-f]{64})$/.exec(v);
 if(!m)fail();return m[1];
}
const setCookie=t=>COOKIE+'='+t+'; Path=/; Secure; HttpOnly; SameSite=Strict';
function respond(res,status,value,extra={}){
 const bytes=Buffer.from(JSON.stringify(value));
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Content-Length':bytes.length,'Cache-Control':'no-store','Pragma':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",...extra});
 res.end(bytes);
}
async function body(req){
 if(one(req,'content-type')!=='application/json'||one(req,'content-encoding')!==undefined)fail();
 const length=one(req,'content-length');
 if(length===undefined||!/^\d{1,4}$/.test(length)||Number(length)<1||Number(length)>MAX_BODY||one(req,'transfer-encoding')!==undefined)fail();
 const chunks=[];let count=0;
 for await(const chunk of req){count+=chunk.length;if(count>MAX_BODY)fail();chunks.push(chunk)}
 if(count!==Number(length))fail();
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
}
export function createLabTransport({authority,origin,consumeVerifiedIdentity,clock=()=>performance.now()}){
 const parsed=new URL(origin);
 if(parsed.protocol!=='https:'||parsed.hostname!=='127.0.0.1'||!parsed.port||parsed.origin!==origin||typeof consumeVerifiedIdentity!=='function')fail();
 const csrfKey=randomBytes(32);
 const csrf=t=>createHmac('sha256',csrfKey).update(t,'ascii').digest('hex');
 let started=-1,last=-1,attempts=0;
 const admitLogin=()=>{
  const n=clock();if(!Number.isFinite(n)||n<0||n<last)fail();last=n;
  if(started<0||n-started>=WINDOW_MS){started=n;attempts=0}
  if(attempts>=LOGIN_LIMIT)return false;attempts++;return true;
 };
 return async(req,res)=>{
  try{
   if(req.socket.encrypted!==true||req.socket.remoteAddress!=='127.0.0.1'||one(req,'host')!==parsed.host||one(req,'origin')!==origin||one(req,'authorization')!==undefined||req.method!=='POST')fail();
   if(!['/session','/command','/logout'].includes(req.url))fail();
   if(req.url==='/session'){
    if(one(req,'cookie')!==undefined||one(req,'x-factea-csrf')!==undefined)fail();
    if(!admitLogin()){req.resume();return respond(res,429,{error:'REFUSED'},{'Retry-After':'60'})}
    const value=await body(req);
    if(!exact(value,'proof')||!tokenOk(value.proof))fail();
    const identity=consumeVerifiedIdentity(value.proof);
    if(!exact(identity,'actorId,companyId')||!isCompanyId(identity.actorId)||!isCompanyId(identity.companyId))fail();
    const token=authority.issueAfterVerifiedIdentityFromHarness(identity.companyId,identity.actorId);
    return respond(res,200,{csrf:csrf(token)},{'Set-Cookie':setCookie(token)});
   }
   const token=cookie(req),provided=one(req,'x-factea-csrf');
   if(!tokenOk(provided)||!timingSafeEqual(Buffer.from(provided,'hex'),Buffer.from(csrf(token),'hex')))fail();
   const value=await body(req);
   if(req.url==='/logout'){
    if(!exact(value,''))fail();authority.logout(token);
    return respond(res,200,{ok:true},{'Set-Cookie':setCookie('')+'; Max-Age=0'});
   }
   return respond(res,200,authority.dispatch(token,value));
  }catch{
   // Never return internal exception, credentials, proof, raw payload, or policy.
   req.resume();if(!res.headersSent&&!res.destroyed)respond(res,403,{error:'REFUSED'});
  }
 };
}
