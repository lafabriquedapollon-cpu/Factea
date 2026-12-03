// Isolated metadata-only feasibility model; PDF byte verification and database integration are deliberately absent.
function canonical(v){return JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x)}
export function mergeRegistry(local,incoming,documents){
 const digest=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
 const iso=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
 const keys=['id','documentId','sourceHash','pdfHash','createdAt','byteLength','fileName'];
 const docIds=new Set(documents.map(d=>d.id));if(docIds.size!==documents.length)throw Error('duplicate document');
 const refs=new Map(documents.map(d=>[d.id,d]));
 function parse(reg){
  if(!reg||reg.version!==1||Object.keys(reg).length!==2||!Array.isArray(reg.entries)||reg.entries.length>500)throw Error('invalid registry');
  const ids=new Set();
  for(const e of reg.entries){
   if(!e||Object.keys(e).length!==keys.length||keys.some(k=>!Object.prototype.hasOwnProperty.call(e,k))||typeof e.id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(e.id)||ids.has(e.id)||!digest(e.sourceHash)||!digest(e.pdfHash)||!iso(e.createdAt)||!Number.isSafeInteger(e.byteLength)||e.byteLength<5||e.byteLength>5000000||typeof e.fileName!=='string'||!/^[A-Za-z0-9_-]{1,150}-copie-personnalisee\.pdf$/.test(e.fileName))throw Error('invalid copy');
   ids.add(e.id);const doc=refs.get(e.documentId);
   if(!doc||!['FACTURE','BL'].includes(doc.type)||!['FINALIZED','PAID','CANCELLED'].includes(doc.status)||doc.sourceHash!==e.sourceHash)throw Error('copy without matching immutable source');
  }
  return reg.entries;
 }
 const entries=new Map();
 for(const e of [...parse(local),...parse(incoming)]){
  if(entries.has(e.id)&&canonical(entries.get(e.id))!==canonical(e))throw Error('copy conflict');
  entries.set(e.id,e);
 }
 if(entries.size>500||[...entries.values()].reduce((sum,e)=>sum+e.byteLength,0)>50000000)throw Error('archive limit');
 return {version:1,entries:[...entries.values()].sort((a,b)=>a.id.localeCompare(b.id)).map(e=>({...e}))};
}
