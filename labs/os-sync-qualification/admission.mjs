import {isCompanyId} from '../../src/domain/osCompanyCatalog.ts';

// Pure lab contract. Inputs MUST already be authenticated and anchor independently approved.
// This is not a signature checker, sync engine, or authorization to apply a snapshot.
const fail=()=>{throw Error('Synchronisation refusée')};
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
function parse(v){
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).sort().join(',')!=='companyId,digest,parentDigest,sequence,version'||v.version!==1||!isCompanyId(v.companyId)||!Number.isSafeInteger(v.sequence)||v.sequence<0||!hash(v.digest))fail();
 if(v.sequence===0?v.parentDigest!==null:!hash(v.parentDigest)||v.parentDigest===v.digest)fail();
 return {version:1,companyId:v.companyId,sequence:v.sequence,parentDigest:v.parentDigest,digest:v.digest};
}
export function planAuthenticatedSyncAdmission(expectedCompany,approvedAnchor,authenticatedCandidate){
 if(!isCompanyId(expectedCompany))fail();
 const a=parse(approvedAnchor),c=parse(authenticatedCandidate);
 if(a.companyId!==expectedCompany||c.companyId!==expectedCompany)fail();
 if(c.sequence===a.sequence&&c.digest===a.digest&&c.parentDigest===a.parentDigest)return Object.freeze({kind:'ALREADY_CURRENT'});
 if(a.sequence===Number.MAX_SAFE_INTEGER||c.sequence!==a.sequence+1||c.parentDigest!==a.digest||c.digest===a.digest)fail();
 return Object.freeze({kind:'STAGE_SUCCESSOR',expectedAnchor:Object.freeze(a),candidate:Object.freeze(c)});
}
