import test from 'node:test';import assert from 'node:assert/strict';
import {labPaymentLinkRequest,ChariSandboxLinkClient} from '../labs/os-license-qualification/charipay-link-client.mjs';
const order={orderId:'11111111-2222-4333-8444-555555555555',amountMinor:14990};
const key='chari_sk_test_fixture';const ref='pl_example';
const binding={amount:149.9,externalId:labPaymentLinkRequest(order).externalId};
const json=(x,status=200)=>new Response(JSON.stringify({...binding,...x}),{status,headers:{'content-type':'application/json'}});
test('E3b deterministic single-use test order with MAD major units',()=>{const a=labPaymentLinkRequest(order);assert.equal(a.body.amount,149.9);assert.equal(a.body.singleUse,true);assert.equal(a.body.paymentMethod,'CARD');assert.deepEqual(a,labPaymentLinkRequest(order));assert.notEqual(a.idempotencyKey,labPaymentLinkRequest({...order,orderId:'11111111-2222-4333-8444-555555555556'}).idempotencyKey);assert.equal(labPaymentLinkRequest({...order,amountMinor:1}).body.amount,.01);});
test('E3b rejects unsafe order and amounts before network',()=>{for(const amountMinor of [0,-1,1.1,NaN,Infinity,'14990',100000001])assert.throws(()=>labPaymentLinkRequest({...order,amountMinor}));assert.throws(()=>labPaymentLinkRequest({...order,orderId:'../live'}));assert.throws(()=>new ChariSandboxLinkClient({testKey:'chari_sk_live_fixture'}));});
test('E3b exact API origin, key header and stable replay request',async()=>{const calls=[];const c=new ChariSandboxLinkClient({testKey:key,fetchImpl:async(u,o)=>{calls.push([u,o]);return json({reference:ref,currency:'MAD',status:'ACTIVE'},calls.length===1?201:200)}});assert.deepEqual(await c.create(order),await c.create(order));assert.equal(calls[0][0],'https://api-psp.charipay.ma/v1/payment-links');const opts=calls[0][1];assert.equal(opts.redirect,'error');assert.equal(opts.headers['X-CHARI-PAY-API-KEY'],key);assert.equal(opts.headers['Idempotency-Key'],calls[1][1].headers['Idempotency-Key']);assert.equal(opts.body,calls[1][1].body);});
test('E3b read status is not a licence or proof of paid coverage',async()=>{const c=new ChariSandboxLinkClient({testKey:key,fetchImpl:async(u,o)=>{assert.equal(u,'https://api-psp.charipay.ma/v1/payment-links/'+ref);assert.equal(o.method,'GET');assert.equal(o.body,undefined);return json({reference:ref,currency:'MAD',status:'PAID',paid:true})}});assert.deepEqual(await c.read(ref,order),{kind:'LINK_OBSERVATION_LAB_ONLY',reference:ref,status:'PAID'});await assert.rejects(c.read('pl_../live',order));});
test('E3b malformed provider responses fail closed',async()=>{for(const x of [{reference:ref,currency:'USD'},{reference:'pl_other',currency:'MAD',status:'PAID'},{reference:ref,currency:'MAD',status:123}]){const c=new ChariSandboxLinkClient({testKey:key,fetchImpl:async()=>json(x)});await assert.rejects(c.read(ref,order));}});
test('E3b redirects and error bodies are never followed or exposed',async()=>{for(const status of [302,401,403,429,500]){const c=new ChariSandboxLinkClient({testKey:key,fetchImpl:async()=>json({secret:key},status)});await assert.rejects(c.create(order),{message:'SANDBOX_HTTP_REJECTED'});}const c=new ChariSandboxLinkClient({testKey:key,fetchImpl:async()=>{throw Error(key)}});await assert.rejects(c.create(order),{message:'SANDBOX_TRANSPORT_FAILED'});});
test('E3b rejects non-JSON and oversized response',async()=>{for(const response of [new Response('html'),json({x:'x'.repeat(256*1024)})]){const c=new ChariSandboxLinkClient({testKey:key,fetchImpl:async()=>response});await assert.rejects(c.create(order));}});

test('E3c opaque safe references without documented prefix remain bound to exact order',async()=>{
 const reference='ABC-123_opaque';const calls=[];
 const c=new ChariSandboxLinkClient({testKey:key,fetchImpl:async(u,o)=>{calls.push(u);return json({reference,currency:'MAD',status:'ACTIVE'});}});
 const result=await c.create(order);assert.equal(result.reference,reference);
 assert.equal((await c.read(reference,order)).status,'ACTIVE');
 assert.equal(calls[1],'https://api-psp.charipay.ma/v1/payment-links/'+reference);
});
test('E3c unsafe references fail before read or when returned by create',async()=>{
 for(const reference of ['', '.', '..','a/b','a%2Fb','a?b','a#b','a\\b','a\n',' a','a'.repeat(132)]){
  let calls=0;const c=new ChariSandboxLinkClient({testKey:key,fetchImpl:async()=>{calls++;return json({reference,currency:'MAD',status:'ACTIVE'})}});
  await assert.rejects(c.read(reference,order),{message:'INVALID_LINK_REFERENCE'});assert.equal(calls,0);
  await assert.rejects(c.create(order),{message:'INVALID_LINK_RESPONSE'});
 }
});
test('E3c create and read reject wrong order or amount even with valid reference',async()=>{
 for(const patch of [{amount:149.91},{amount:'149.90'},{amount:null},{externalId:'other-order'},{externalId:null}]){
  const c=new ChariSandboxLinkClient({testKey:key,fetchImpl:async()=>json({reference:ref,currency:'MAD',status:'ACTIVE',...patch})});
  await assert.rejects(c.create(order),{message:'INVALID_LINK_RESPONSE'});
  await assert.rejects(c.read(ref,order),{message:'INVALID_LINK_RESPONSE'});
 }
});

import {distinctTransactionArrays,boundedTransactionRows} from '../labs/os-license-qualification/charipay-transaction-envelope.mjs';
test('E3e actual data array is counted once by identity',()=>{
 const rows=[{operationId:1}];const payload={data:rows};
 assert.deepEqual(distinctTransactionArrays(payload),[rows]);
 assert.equal(boundedTransactionRows(payload),rows);
});
test('E3e rejects distinct arrays even if contents match',()=>{
 assert.throws(()=>boundedTransactionRows({data:[{operationId:1}],items:[{operationId:1}]}),{message:'TX_LIST_CONTRACT_UNKNOWN'});
});
test('E3e rejects unknown or unbounded envelopes',()=>{
 for(const payload of [{},null,{data:Array.from({length:11},()=>({}))}])assert.throws(()=>boundedTransactionRows(payload),{message:'TX_LIST_CONTRACT_UNKNOWN'});
 assert.deepEqual(boundedTransactionRows({data:[]}),[]);
});

import {selectTransactionForDetail} from '../labs/os-license-qualification/charipay-transaction-envelope.mjs';
test('E3e unique matching-amount candidate is diagnostic only without identifier',()=>{
 const candidate={eligible:true};const select=rows=>selectTransactionForDetail(rows,x=>x.exact===true,x=>x.eligible===true);
 assert.deepEqual(select([candidate]),{row:candidate,listExact:false});
 const exact={eligible:true,exact:true};assert.deepEqual(select([candidate,exact]),{row:exact,listExact:true});
 assert.equal(select([candidate,{eligible:true}]),null);
 assert.equal(select([exact,{...exact}]),null);
 assert.equal(select([{eligible:false}]),null);
 assert.equal(select([{eligible:false,exact:true},candidate]),null);
 assert.equal(select([]),null);
});

import {exactSandboxTransactionDetail} from '../labs/os-license-qualification/charipay-transaction-envelope.mjs';
test('E3e observed detail externalReference binds exact successful payment',()=>{
 const expected={operationId:42,reference:'PL-SYNTHETIC',amount:149.9};
 const detail={operationId:42,externalReference:expected.reference,status:'SUCCESS',type:'PAYMENT',currency:'MAD',amount:149.9};
 assert.equal(exactSandboxTransactionDetail(detail,expected),true);
 for(const patch of [{externalReference:'OTHER'},{externalReference:undefined},{externalReference:null},{externalReference:'pl-synthetic'},{operationId:43},{operationId:'42'},{status:'PENDING'},{type:'REFUND'},{currency:'USD'},{amount:149.91},{amount:'149.9'}])assert.equal(exactSandboxTransactionDetail({...detail,...patch},expected),false);
 assert.equal(exactSandboxTransactionDetail({...detail,externalReference:undefined,reference:expected.reference},expected),false);
 assert.equal(exactSandboxTransactionDetail(detail,{...expected,reference:''}),false);
});
