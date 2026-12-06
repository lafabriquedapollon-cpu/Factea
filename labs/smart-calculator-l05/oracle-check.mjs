import {readFileSync} from 'node:fs';
import {oracleChecks,referenceChecks} from './checks.mjs';
referenceChecks();
const n=oracleChecks(JSON.parse(readFileSync(process.argv[2],'utf8')));
if(n!==240)throw Error('fixture count');
console.log('SC_L05_BUSINESS_ORACLE 240/240');
