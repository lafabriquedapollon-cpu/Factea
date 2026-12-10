import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scPreviewOriginAllowed} from '../src/data/scPreviewOrigin.ts';
const origin='https://factea-scqa-fixture-achraf-benmoussa-s-projects.vercel.app';
const input={mode:'sc-preview-qualification',origin,pinned:origin,project:'factea-scqa',secure:true};
test('preview exact pinned secure origin and separate mode',()=>{assert.equal(scPreviewOriginAllowed(input),true);});
test('production, aliases, other deployments, insecure and wrong mode refuse',()=>{
 for(const x of [{origin:'https://facture-pwa.vercel.app',pinned:'https://facture-pwa.vercel.app'},{origin:'https://factea-scqa-git-test-achraf-benmoussa-s-projects.vercel.app',pinned:'https://factea-scqa-git-test-achraf-benmoussa-s-projects.vercel.app'},{origin:'https://other-achraf-benmoussa-s-projects.vercel.app'},{mode:'archive-release'},{mode:'sc-qualification'},{secure:false},{project:'facture-pwa'},{pinned:undefined},{origin:'http://127.0.0.1:4189',pinned:'http://127.0.0.1:4189'}])assert.equal(scPreviewOriginAllowed({...input,...x}),false);
});
