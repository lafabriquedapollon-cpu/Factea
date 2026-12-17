import test from 'node:test';
import assert from 'node:assert/strict';
import {pesIphoneScope,PES_IPHONE_ORIGIN,PES_IPHONE_DB} from '../src/data/pesIphonePreviewScope.ts';
const good={mode:'pes-iphone-preview',origin:PES_IPHONE_ORIGIN,pin:PES_IPHONE_ORIGIN,secure:true,dev:false,enabled:'1'};
test('R75 only exact origin, exact database, opt-in build',()=>{
 assert.equal(pesIphoneScope(good,PES_IPHONE_DB),true);
 for(const x of [{origin:'https://facture-pwa.vercel.app'},{origin:'http://127.0.0.1:4193'},{origin:'https://other.vercel.app'},{origin:PES_IPHONE_ORIGIN+'.evil.invalid'},{pin:'*'},{secure:false},{dev:true},{enabled:undefined},{mode:'os17-commercial-release'}])assert.equal(pesIphoneScope({...good,...x},PES_IPHONE_DB),false);
 assert.equal(pesIphoneScope(good,'facture-pwa-production-r9'),false);
});
