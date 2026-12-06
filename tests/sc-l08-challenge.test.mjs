import test from 'node:test';import assert from 'node:assert/strict';import {challengeChecks} from '../labs/smart-calculator-l08/checks.mjs';
test('post-freeze intent and field challenge, exact evidence and no action',()=>{const r=challengeChecks();assert.equal(r.conservative,20);assert.equal(r.correctFields,28);assert.equal(r.unsafeActions,0);console.log('SC_L08_CHALLENGE',JSON.stringify(r));});
