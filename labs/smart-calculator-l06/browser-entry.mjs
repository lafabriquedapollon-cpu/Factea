import rows from './oracle.generated.json';import {runAll} from './checks.mjs';globalThis.scRun=()=>runAll(rows);
