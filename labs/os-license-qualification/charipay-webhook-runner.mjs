// E3h: local runner only. Never creates a tunnel or exposes a public endpoint.
import {mkdtempSync,chmodSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {LabChariInbox} from './charipay-webhook-inbox.mjs';
import {createLabWebhookReceiver} from './charipay-webhook-http.mjs';
export async function startLocalWebhookLab({secret,mode}={}){
 if(mode!=='SANDBOX_LAB_ONLY'||typeof secret!=='string'||secret.length<16||secret.length>512||/\s/.test(secret)||secret.startsWith('chari_sk_'))throw Error('INVALID_SANDBOX_WEBHOOK_CONFIG');
 const dir=mkdtempSync(join(tmpdir(),'factea-charipay-lab-'));
 if(process.platform!=='win32')chmodSync(dir,0o700);
 const path=join(dir,'inbox.sqlite');
 const inbox=new LabChariInbox(path);
 let receiver;
 try{
  if(process.platform!=='win32'){chmodSync(path,0o600);if((statSync(path).mode&0o077)!==0)throw Error('INBOX_PERMISSIONS');}
  receiver=createLabWebhookReceiver({inbox,secret});
  const url=await receiver.start();
  let closed=false;
  return {url,dir,count:()=>inbox.count(),async close(){if(closed)return;closed=true;try{await receiver.close()}finally{inbox.close()}}};
 }catch(e){try{await receiver?.close()}finally{inbox.close()}throw e;}
}
async function cli(){
 const lab=await startLocalWebhookLab({mode:process.env.FACTEA_WEBHOOK_MODE,secret:process.env.CHARIPAY_SANDBOX_WEBHOOK_SECRET});
 console.log('FACTEA_SANDBOX_LOOPBACK '+lab.url);
 console.log('LOCAL_INBOX_DIRECTORY '+lab.dir);
 let closing=false;
 async function stop(){
  if(closing)return;closing=true;
  try{console.log('OBSERVATION_COUNT '+lab.count());await lab.close();}catch{process.exitCode=1;}
 }
 process.once('SIGINT',stop);process.once('SIGTERM',stop);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)cli().catch(()=>{console.error('LOCAL_WEBHOOK_LAB_START_FAILED');process.exitCode=1;});
