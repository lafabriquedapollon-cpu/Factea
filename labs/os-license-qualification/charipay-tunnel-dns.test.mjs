import test from 'node:test';
import assert from 'node:assert/strict';
import {awaitQuickTunnelDNS} from './charipay-tunnel-dns.mjs';
const origin='https://synthetic-lab.trycloudflare.com';
test('transient DNS resolves after bounded backoff',async()=>{
 let calls=0;const delays=[];
 assert.equal(await awaitQuickTunnelDNS(origin,{lookupImpl:async()=>{if(++calls<3)throw Object.assign(Error(),{code:'ENOTFOUND'});return [{address:'192.0.2.1',family:4}];},delayImpl:async n=>delays.push(n)}),3);
 assert.deepEqual(delays,[1000,2000]);
});
test('persistent DNS failure stops and non-transient errors are not retried',async()=>{
 let calls=0;const delays=[];
 await assert.rejects(awaitQuickTunnelDNS(origin,{lookupImpl:async()=>{calls++;throw Object.assign(Error(),{code:'EAI_AGAIN'});},delayImpl:async n=>delays.push(n)}),{message:'TUNNEL_DNS_NOT_READY'});
 assert.equal(calls,6);assert.deepEqual(delays,[1000,2000,4000,8000,8000]);
 await assert.rejects(awaitQuickTunnelDNS(origin,{lookupImpl:async()=>{throw Object.assign(Error(),{code:'EACCES'});},delayImpl:async()=>assert.fail()}),{code:'EACCES'});
});
test('DNS scope remains only generated HTTPS quick tunnel hosts',async()=>{
 for(const url of ['http://x.trycloudflare.com','https://trycloudflare.com','https://x.trycloudflare.com.evil.test','https://x.trycloudflare.com:444','https://x.trycloudflare.com/foo','https://user@x.trycloudflare.com'])await assert.rejects(awaitQuickTunnelDNS(url,{lookupImpl:async()=>assert.fail()}),{message:'TUNNEL_ORIGIN_INVALID'});
});
