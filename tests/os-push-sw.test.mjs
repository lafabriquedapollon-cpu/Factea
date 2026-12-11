import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {execFileSync} from 'node:child_process';import vm from 'node:vm';import {parsePushPublicKey} from '../src/data/osPushConfig.ts';
test('public VAPID key is canonical uncompressed P-256 encoding',()=>{const b=Buffer.alloc(65);b[0]=4;assert.equal(parsePushPublicKey(b.toString('base64url'))?.length,65);b[0]=3;assert.equal(parsePushPublicKey(b.toString('base64url')),null);assert.equal(parsePushPublicKey('bad'),null)});
test('generated SW opt-in only; push generic no payload parsing, click only fixed same-origin agenda',async()=>{
 const d=await mkdtemp(join(tmpdir(),'factea-push-sw-'));
 try{
  await writeFile(join(d,'index.html'),'<html></html>');execFileSync(process.execPath,['scripts/build-sw.mjs',d]);const disabled=await readFile(join(d,'sw.js'),'utf8');
  assert.ok(!disabled.includes("addEventListener('push'"));const m0=JSON.parse(await readFile(join(d,'precache.json'),'utf8'));
  execFileSync(process.execPath,['scripts/build-sw.mjs',d,'--os04h-push']);const enabled=await readFile(join(d,'sw.js'),'utf8'),m1=JSON.parse(await readFile(join(d,'precache.json'),'utf8'));assert.notEqual(m0.cache,m1.cache);assert.deepEqual(m0.manifest,m1.manifest);
  const events={},shown=[],opened=[];let closed=0,wait;
  const self={location:{origin:'https://facture-pwa.vercel.app'},addEventListener:(k,f)=>events[k]=f,registration:{showNotification:async(...a)=>shown.push(a)},clients:{matchAll:async()=>[],openWindow:async u=>opened.push(u)}};
  vm.runInNewContext(enabled,{self,URL,Set});
  events.push({get data(){throw Error('payload must never be read')},waitUntil:p=>wait=p});await wait;
  assert.equal(JSON.stringify(shown),JSON.stringify([['FACTEA',{body:'Vous avez des rappels dans FACTEA.',tag:'factea-reminders',icon:'/factea-mark.svg'}]]));
  events.notificationclick({notification:{close:()=>closed++,data:{url:'https://evil.invalid'}},waitUntil:p=>wait=p});await wait;
  assert.equal(closed,1);assert.deepEqual(opened,['https://facture-pwa.vercel.app/?factea=agenda']);
 }finally{await rm(d,{recursive:true,force:true})}
});
