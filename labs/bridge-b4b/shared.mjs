// Common diagnostic helpers, not FACTEA runtime.
import fs from 'node:fs';import assert from 'node:assert/strict';import {performance} from 'node:perf_hooks';
export const d=JSON.parse(fs.readFileSync('engine-inputs.json','utf8'));
export const norm=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export const alias=new Map(d.catalog.flatMap(c=>c.aliases.map(a=>[norm(a),c.id])));
export function idsFromSpans(spans){return [...new Set(spans.map(s=>alias.get(norm(s))).filter(Boolean))].sort()}
export function writeRows(out,rows){assert.equal(rows.length,d.cases.length);fs.writeFileSync(out+'/rows.json',JSON.stringify(rows,null,2)+'\n')}
export function time(fn){const t=performance.now();return Promise.resolve(fn()).then(v=>({value:v,ms:performance.now()-t}))}
