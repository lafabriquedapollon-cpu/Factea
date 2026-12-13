import {createHash} from 'node:crypto';
import {OS_CATALOGUE,OS_MODULE_IDS} from '../../src/domain/osModuleRegistry.ts';

// Synthetic catalogue contract only. No provider, payment, checkout, license issuance,
// product configuration or real commercial approval. All prices are integer MAD cents.
const fail=()=>{throw Error('Catalogue LAB refusé')};
const exact=(x,k)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k;
const token=x=>typeof x==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(x);
const integer=x=>Number.isSafeInteger(x)&&x>0;
const future=new Set(OS_CATALOGUE.filter(m=>m.scope==='future').map(m=>m.id));
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const freeze=x=>{if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x)}return x};
function ids(raw,allowed,min=1){
 if(!Array.isArray(raw)||raw.length<min||raw.length>allowed.length||new Set(raw).size!==raw.length||raw.some(x=>!allowed.includes(x)))fail();
 return [...raw].sort(cmp);
}
export function parseLabBillingCatalogue(raw){
 if(!exact(raw,'currency,modules,offers,revision,trial,version')||raw.version!==1||!integer(raw.revision)||raw.currency!=='MAD'||!exact(raw.modules,[...OS_MODULE_IDS].sort(cmp).join(','))||!Array.isArray(raw.offers)||raw.offers.length<1||raw.offers.length>64)fail();
 const modules=Object.fromEntries([...OS_MODULE_IDS].sort(cmp).map(id=>{
  const mode=raw.modules[id];if(future.has(id)?mode!=='UNAVAILABLE':!['FREE','PREMIUM'].includes(mode))fail();return [id,mode];
 }));
 const premium=OS_MODULE_IDS.filter(id=>modules[id]==='PREMIUM');
 if(!premium.length||!OS_MODULE_IDS.some(id=>modules[id]==='FREE'))fail();
 for(const m of OS_CATALOGUE){
  if(modules[m.id]==='FREE'&&m.dependencies.some(dep=>modules[dep]!=='FREE'))fail();
 }
 if(!exact(raw.trial,'days,modules')||raw.trial.days!==30)fail();
 const trial={days:30,modules:ids(raw.trial.modules,premium)};
 const seen=new Set(),singles=new Set(),offerScopes=new Set();
 const offers=raw.offers.map(o=>{
  if(!exact(o,'annualMinor,id,kind,modules,monthlyMinor')||!token(o.id)||seen.has(o.id)||!['MODULE','PACK'].includes(o.kind)||!integer(o.monthlyMinor)||!integer(o.annualMinor))fail();
  seen.add(o.id);const m=ids(o.modules,premium,o.kind==='PACK'?2:1);
  if(o.kind==='MODULE'){if(m.length!==1||singles.has(m[0]))fail();singles.add(m[0])}
  const scope=m.join(',');if(offerScopes.has(scope))fail();offerScopes.add(scope);
  // An offer cannot require a paid dependency that it omits.
  for(const id of m)for(const dep of OS_CATALOGUE.find(x=>x.id===id).dependencies)if(modules[dep]!=='FREE'&&!m.includes(dep))fail();
  return {id:o.id,kind:o.kind,modules:m,monthlyMinor:o.monthlyMinor,annualMinor:o.annualMinor};
 }).sort((a,b)=>cmp(a.id,b.id));
 if(premium.some(m=>!singles.has(m))||!offers.some(o=>o.kind==='PACK'))fail();
 return freeze({version:1,revision:raw.revision,currency:'MAD',modules,trial,offers});
}
export function labCatalogueAnchor(raw){
 const c=parseLabBillingCatalogue(raw);return Object.freeze({revision:c.revision,digest:sha(c)});
}
export function approveLabBillingCatalogue(raw,anchor){
 const c=parseLabBillingCatalogue(raw);if(!exact(anchor,'digest,revision')||anchor.revision!==c.revision||anchor.digest!==sha(c))fail();return c;
}
export function quoteLabOffer(raw,anchor,{offerId,period}={}){
 const c=approveLabBillingCatalogue(raw,anchor);
 if(!['MONTH','YEAR'].includes(period)||!token(offerId))fail();
 const o=c.offers.find(x=>x.id===offerId);if(!o)fail();
 // Quote is immutable fixture data, never proof of payment or an entitlement.
 return freeze({catalogueRevision:c.revision,catalogueDigest:sha(c),offerId,period,currency:c.currency,amountMinor:period==='MONTH'?o.monthlyMinor:o.annualMinor,modules:[...o.modules],mode:'LAB_ONLY'});
}
