// E3g HTTP rehearsal on loopback only. No public hosting, licence or payment mutation.
import {createServer} from 'node:http';
import {boundedWebhookBytes} from './charipay-webhook-inbox.mjs';
const MAX=256*1024;
export const LAB_WEBHOOK_PATH='/lab/charipay/webhook';
export function createLabWebhookReceiver({inbox,secret,nextSecret,clock=Date.now}={}){
 if(!inbox||typeof inbox.admit!=='function'||typeof secret!=='string'||!secret.length||typeof clock!=='function')throw Error('INVALID_RECEIVER_CONFIG');
 const reply=(res,status)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','Connection':'close'});res.end(JSON.stringify({accepted:status===200}));};
 const server=createServer({maxHeaderSize:8192,requestTimeout:5000,headersTimeout:3000,keepAliveTimeout:1000},async(req,res)=>{
  if(req.socket.localAddress!=='127.0.0.1'){reply(res,403);return;}
  if(req.url!==LAB_WEBHOOK_PATH){reply(res,404);return;}
  if(req.method!=='POST'){reply(res,405);return;}
  const encoding=req.headers['content-encoding'];
  if(encoding!==undefined&&encoding!=='identity'){reply(res,415);return;}
  if(typeof req.headers['content-type']!=='string'||!/^application\/json(?:\s*;[^\r\n]*)?$/i.test(req.headers['content-type'])){reply(res,415);return;}
  if(req.headers['content-length']!==undefined){
   const n=Number(req.headers['content-length']);
   if(!Number.isSafeInteger(n)||n<=0){reply(res,400);return;}
   if(n>MAX){reply(res,413);return;}
  }
  try{
   const raw=await boundedWebhookBytes(req);
   const result=inbox.admit({rawHeaders:req.rawHeaders,raw,secret,nextSecret,now:clock()});
   reply(res,result.status);
  }catch(e){
   if(!res.destroyed&&!res.headersSent)reply(res,e?.message==='BODY_LIMIT'?413:e?.message==='INVALID_BODY'?400:503);
  }
 });
 server.maxHeadersCount=64;
 server.maxConnections=8;
 server.setTimeout(5000,socket=>socket.destroy());
 return {
  async start(){
   await new Promise((resolve,reject)=>{
    const onError=e=>reject(e);
    server.once('error',onError);
    server.listen(0,'127.0.0.1',()=>{server.removeListener('error',onError);resolve();});
   });
   return 'http://127.0.0.1:'+server.address().port+LAB_WEBHOOK_PATH;
  },
  async close(){if(server.listening)await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
 };
}
