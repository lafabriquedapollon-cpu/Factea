import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {rational,quantize} from '../../src/domain/smartCalculator/exact.ts';
const rows=JSON.parse(readFileSync(process.argv[2],'utf8'));
assert.equal(rows.length,423);
for(const r of rows)assert.equal(quantize(rational(BigInt(r.n),BigInt(r.d)),r.scale,r.mode).toString(),r.expected);
console.log('SC_L04B_PYTHON_ORACLE 423/423');
