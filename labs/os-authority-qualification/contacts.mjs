import {createHash} from 'node:crypto';
import {isCompanyId} from '../../src/domain/osCompanyCatalog.ts';
import {clientConflict} from '../../src/data/memory.ts';
import {recordSnapshot} from '../../src/data/reviewedRecord.ts';

/** D2b2: concrete pilot wire and pure plans, not a dispatcher or trusted storage.
 * Only synthetic fixtures. D3 must authenticate, authorize, load and commit under one
 * authority transaction. Never trust a client-supplied actor, row, clock or generated ID.
 */
const FIELDS=['name','company','address','ice','ifNumber','phone','email'];
const LIMITS={name:160,company:160,address:500,ice:64,ifNumber:64,phone:80,email:254};
const MAX_ROWS=10000,MAX_PAGE=50;
const fail=()=>{throw Error('Requête contact invalide ou obsolète')};
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const exact=(v,keys)=>plain(v)&&Object.keys(v).sort().join(',')===[...keys].sort().join(',');
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const token=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
function fields(v){
 if(!exact(v,FIELDS))fail();
 const out={};
 for(const k of FIELDS){const x=v[k];if(typeof x!=='string'||x.length>LIMITS[k]||x!==x.trim()||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(x))fail();out[k]=x}
 if(!out.name&&!out.company)fail();return out;
}
export function parseContactCommand(raw){
 if(!plain(raw)||!isCompanyId(raw.companyId)||!integer(raw.revision,0,Number.MAX_SAFE_INTEGER)||!isCompanyId(raw.requestId))fail();
 const base={companyId:raw.companyId,revision:raw.revision,requestId:raw.requestId,command:raw.command},keys=['companyId','revision','requestId','command','payload'],p=raw.payload;
 if(!exact(raw,keys))fail();
 if(raw.command==='contacts.list'&&exact(p,['offset','limit'])&&integer(p.offset,0,MAX_ROWS)&&integer(p.limit,1,MAX_PAGE))return {...base,payload:{offset:p.offset,limit:p.limit}};
 if(raw.command==='contacts.get'&&exact(p,['id'])&&isCompanyId(p.id))return {...base,payload:{id:p.id}};
 if(raw.command==='contacts.create'&&exact(p,['fields']))return {...base,payload:{fields:fields(p.fields)}};
 if(raw.command==='contacts.update'&&exact(p,['id','expected','fields'])&&isCompanyId(p.id)&&token(p.expected))return {...base,payload:{id:p.id,expected:p.expected,fields:fields(p.fields)}};
 return fail();
}
export function contactAuthorizationRequest(raw){
 const q=parseContactCommand(raw);
 return {companyId:q.companyId,revision:q.revision,command:q.command==='contacts.list'||q.command==='contacts.get'?'contacts.read':'contacts.write'};
}
function checkedRows(tenant,raw){
 if(!isCompanyId(tenant)||!Array.isArray(raw)||raw.length>MAX_ROWS)fail();
 const seen=new Set(),out=[];
 for(const r of raw){
  if(!exact(r,[...FIELDS,'id','usageCount','createdAt','updatedAt'])||!isCompanyId(r.id)||seen.has(r.id)||!integer(r.usageCount,0,Number.MAX_SAFE_INTEGER)||!stamp(r.createdAt)||!stamp(r.updatedAt)||r.updatedAt<r.createdAt)fail();
  const data=fields(Object.fromEntries(FIELDS.map(k=>[k,r[k]])));seen.add(r.id);out.push({...data,id:r.id,usageCount:r.usageCount,createdAt:r.createdAt,updatedAt:r.updatedAt});
 }
 return out;
}
const review=(tenant,row)=>createHash('sha256').update(recordSnapshot(['contacts-pilot-v1',tenant,row])).digest('hex');
const detail=(tenant,row)=>({id:row.id,fields:Object.fromEntries(FIELDS.map(k=>[k,row[k]])),expected:review(tenant,row)});
/** Input records must originate in the authority's tenant-scoped storage, never the request. */
export function planContactCommand(trustedCompanyId,raw,tenantRows,server){
 const q=parseContactCommand(raw);
 if(q.companyId!==trustedCompanyId)fail();
 const rows=checkedRows(trustedCompanyId,tenantRows),p=q.payload;
 if(q.command==='contacts.list'){
  const list=[...rows].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).slice(p.offset,p.offset+p.limit).map(r=>({id:r.id,name:r.name,company:r.company,phone:r.phone,email:r.email}));
  return {kind:'READ',response:{items:list,nextOffset:p.offset+list.length<rows.length?p.offset+list.length:null}};
 }
 const old=rows.find(r=>r.id===p.id);
 if(q.command==='contacts.get'){if(!old)fail();return {kind:'READ',response:detail(trustedCompanyId,old)}}
 if(!plain(server)||!stamp(server.now))fail();
 let next;
 if(q.command==='contacts.create'){
  if(rows.length>=MAX_ROWS||!isCompanyId(server.generatedId)||rows.some(r=>r.id===server.generatedId))fail();
  next={...p.fields,id:server.generatedId,usageCount:0,createdAt:server.now,updatedAt:server.now};
 }else{
  if(!old||p.expected!==review(trustedCompanyId,old)||server.now<=old.updatedAt)fail();
  next={...p.fields,id:old.id,usageCount:old.usageCount,createdAt:old.createdAt,updatedAt:server.now};
 }
 if(rows.some(r=>r.id!==next.id&&clientConflict(r,next)))fail();
 return {kind:'WRITE',operation:q.command,expected:old?review(trustedCompanyId,old):null,next,response:detail(trustedCompanyId,next)};
}
