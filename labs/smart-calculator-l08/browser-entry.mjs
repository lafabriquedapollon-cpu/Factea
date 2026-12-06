import {referenceChecks,challengeChecks} from './checks.mjs';globalThis.scRun=()=>({...referenceChecks(),challenge:challengeChecks()});
