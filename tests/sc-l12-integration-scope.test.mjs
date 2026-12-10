import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scIntegratedDemoAllowed} from '../src/domain/smartCalculator/integrationScope.ts';
const origin='http://127.0.0.1:4191',valid={mode:'archive-release',flag:'1',origin,pin:origin,secure:true,archiveTarget:true};
test('explicit compiled local archive integration rehearsal only',()=>assert.equal(scIntegratedDemoAllowed(valid),true));
test('normal release, rescue, missing flag, bad origin, DB or insecure context refuse',()=>{for(const delta of [{flag:undefined},{flag:'true'},{flag:'0'},{mode:'release'},{mode:'archive-rescue'},{mode:'archive-release-candidate'},{mode:'development'},{archiveTarget:false},{secure:false},{pin:'http://127.0.0.1:4192'},{origin:'https://facture-pwa.vercel.app',pin:'https://facture-pwa.vercel.app'},{origin:'https://factea-scqa-preview.vercel.app',pin:'https://factea-scqa-preview.vercel.app'},{origin:'http://localhost:4191',pin:'http://localhost:4191'},{origin:'http://127.0.0.1:4192',pin:'http://127.0.0.1:4192'}])assert.equal(scIntegratedDemoAllowed({...valid,...delta}),false,JSON.stringify(delta))});
