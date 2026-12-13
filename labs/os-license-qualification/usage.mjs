import {OS_MODULE_IDS} from '../../src/domain/osModuleRegistry.ts';

// Pure lab decision, NOT activation, authentication, security authorization or billing.
// Caller supplies an independently approved full catalogue and *verified* claims.
// Never gate existing data consultation/export/recovery on commercial expiry.
const DAY=86400000,TRIAL=30*DAY;
const actions=['CONSULT_EXISTING','EXPORT_EXISTING','RECOVER_EXISTING','USE_MODULE'];
const known=x=>typeof x==='string'&&OS_MODULE_IDS.includes(x);
const id=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
const exact=(x,k)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k;
const time=x=>Number.isSafeInteger(x)&&x>=0;
const result=(allowed,reason)=>Object.freeze({allowed,reason});
function parseCatalogue(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==OS_MODULE_IDS.length||!OS_MODULE_IDS.every(k=>Object.hasOwn(raw,k)&&['FREE','PREMIUM'].includes(raw[k])))return null;
 return raw;
}
function claimsValid(x,installationId,catalogue){
 return exact(x,'expiresAt,installationId,kind,modules,startsAt,version')&&x.version===1&&x.installationId===installationId&&['TRIAL','SUBSCRIPTION'].includes(x.kind)&&time(x.startsAt)&&time(x.expiresAt)&&x.expiresAt>x.startsAt&&(x.kind!=='TRIAL'||x.expiresAt-x.startsAt===TRIAL)&&Array.isArray(x.modules)&&x.modules.length>0&&x.modules.length<=OS_MODULE_IDS.length&&new Set(x.modules).size===x.modules.length&&x.modules.every(m=>known(m)&&catalogue[m]==='PREMIUM');
}
export function evaluateLabUsage({module,action,approvedCatalogue,installationId,verifiedClaims,trustedNow}={}){
 if(!known(module)||!actions.includes(action))return result(false,'UNKNOWN_REQUEST');
 // Commercial layer never blocks access to existing data. All existing auth and safety gates still apply.
 if(action!=='USE_MODULE')return result(true,'EXISTING_DATA_PROTECTED');
 const catalogue=parseCatalogue(approvedCatalogue);
 if(!catalogue)return result(false,'CATALOGUE_UNAPPROVED');
 if(catalogue[module]==='FREE')return result(true,'FREE');
 if(!id(installationId)||!claimsValid(verifiedClaims,installationId,catalogue))return result(false,'UNVERIFIED_OR_INVALID');
 if(!time(trustedNow))return result(false,'TIME_UNTRUSTED');
 if(trustedNow<verifiedClaims.startsAt)return result(false,'NOT_STARTED');
 if(trustedNow>=verifiedClaims.expiresAt)return result(false,'EXPIRED');
 return verifiedClaims.modules.includes(module)?result(true,'ENTITLED'):result(false,'NOT_ENTITLED');
}
