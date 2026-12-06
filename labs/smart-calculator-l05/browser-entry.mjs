import {referenceChecks,oracleChecks} from './checks.mjs';
import rows from './oracle.generated.json';
globalThis.scRun=()=>{const r=referenceChecks();return {total:r.total,stages:r.stageCount,oracle:oracleChecks(rows),wire:r.wire}};
