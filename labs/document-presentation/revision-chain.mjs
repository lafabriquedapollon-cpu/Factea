// Isolated feasibility model: append-only proposals; never activates or issues an invoice.
import {createHash} from 'node:crypto';
const canon=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const hash=v=>createHash('sha256').update(canon(v)).digest('hex');
const clone=structuredClone;
const fields=['date','client','clientAddress','clientIce','clientIfNumber','object','lines','globalDiscountPercent','dueDate'];
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T12:00:00Z'))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;
const iso=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
const nonempty=(s,max)=>typeof s==='string'&&s.trim().length>0&&s.length<=max;
const keys=(x,k)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===[...k].sort().join(',');
const reject=(m)=>{throw Error(m)};
export function start(source){
 if(!source||source.type!=='FACTURE'||!['FINALIZED','PAID'].includes(source.status)||!nonempty(source.id,160)||!nonempty(source.number,100)||!date(source.date)||!iso(source.finalizedAt)||!Array.isArray(source.payments))reject('Finalized invoice required');
 return {version:1,source:clone(source),sourceHash:hash(source),revisions:[]};
}
function review(base,request,timestamp){
 if(!keys(request,['patch','reason','reference','distribution','confirmed'])||!nonempty(request.reason,500)||!nonempty(request.reference,160)||request.confirmed!==true||!['NOT_SENT_OR_ACCOUNTED','SENT_OR_ACCOUNTED','UNKNOWN'].includes(request.distribution))reject('Explicit reviewed request required');
 if(!iso(timestamp)||!request.patch||typeof request.patch!=='object'||Array.isArray(request.patch)||!Object.keys(request.patch).length||Object.keys(request.patch).some(k=>!fields.includes(k)))reject('Unsupported correction');
 const next={...clone(base),...clone(request.patch)};
 const changed=fields.filter(k=>canon(base[k])!==canon(next[k]));
 if(!changed.length)reject('No change');
 if(!date(next.date)||next.date>timestamp.slice(0,10)||!nonempty(next.client,500)||!nonempty(next.object,2000)||!Array.isArray(next.lines)||!next.lines.length||next.lines.length>500||!Number.isFinite(next.globalDiscountPercent)||next.globalDiscountPercent<0||next.globalDiscountPercent>100)reject('Invalid proposed document');
 if(next.lines.some(l=>!l||!nonempty(l.id,160)||!nonempty(l.designation,2000)||![l.quantity,l.unitPriceHT,l.vatRate,l.discountPercent].every(Number.isFinite)||l.quantity<=0||l.unitPriceHT<0||l.vatRate<0||l.vatRate>100||l.discountPercent<0||l.discountPercent>100)||new Set(next.lines.map(l=>l.id)).size!==next.lines.length)reject('Invalid lines');
 for(const k of ['clientAddress','clientIce','clientIfNumber'])if(typeof next[k]!=='string'||next[k].length>2000)reject('Invalid client details');
 if(typeof next.dueDate!=='string'||(next.dueDate!==''&&!date(next.dueDate)))reject('Invalid due date');
 const impacts=[];
 if(next.date.slice(0,4)!==base.date.slice(0,4))impacts.push('YEAR_NUMBERING');
 if(next.date.slice(0,7)!==base.date.slice(0,7))impacts.push('TAX_PERIOD');
 if(next.dueDate&&next.dueDate<next.date)impacts.push('DUE_DATE_CONFLICT');
 if(changed.some(k=>['lines','globalDiscountPercent'].includes(k)))impacts.push('FINANCIAL_REVIEW');
 if(changed.some(k=>['client','clientAddress','clientIce','clientIfNumber'].includes(k)))impacts.push('RECIPIENT_REVIEW');
 if(base.payments.length||base.status==='PAID')impacts.push('PAYMENT_REVIEW');
 if(request.distribution!=='NOT_SENT_OR_ACCOUNTED')impacts.push('ISSUED_OR_UNKNOWN_REVIEW');
 return {changed,impacts,proposal:next};
}
export function verify(reg){
 if(!keys(reg,['version','source','sourceHash','revisions'])||reg.version!==1||!Array.isArray(reg.revisions)||reg.revisions.length>100)reject('Invalid registry');
 const root=start(reg.source);
 if(root.sourceHash!==reg.sourceHash)reject('Source hash mismatch');
 let parent=reg.sourceHash,base=reg.source,prior=reg.source.finalizedAt;
 for(let i=0;i<reg.revisions.length;i++){
  const e=reg.revisions[i];
  if(!keys(e,['number','parent','timestamp','request','changed','impacts','proposal','status','hash'])||e.number!==i+2||e.parent!==parent||!iso(e.timestamp)||e.timestamp<prior||e.status!=='REVIEW_REQUIRED')reject('Invalid revision chain');
  const p=review(base,e.request,e.timestamp),{hash:stored,...body}=e;
  if(hash(body)!==stored||canon(p)!==canon({changed:e.changed,impacts:e.impacts,proposal:e.proposal}))reject('Revision mismatch');
  parent=stored;base=e.proposal;prior=e.timestamp;
 }
 return {head:parent,original:clone(reg.source),accountingDocument:clone(reg.source),revisionCount:reg.revisions.length,canIssue:false,canActivate:false};
}
export function append(reg,expectedHead,request,timestamp){
 const v=verify(reg);
 if(v.head!==expectedHead)reject('Stale reviewed version');
 if(reg.revisions.length>=100)reject('Revision limit');
 const prev=reg.revisions.at(-1),base=prev?.proposal??reg.source;
 if(!iso(timestamp)||timestamp<(prev?.timestamp??reg.source.finalizedAt))reject('Non-monotonic timestamp');
 const e={number:reg.revisions.length+2,parent:v.head,timestamp,request:clone(request),...review(base,request,timestamp),status:'REVIEW_REQUIRED'};
 return {...clone(reg),revisions:[...clone(reg.revisions),{...e,hash:hash(e)}]};
}
export function merge(local,incoming){
 verify(local);verify(incoming);
 if(local.sourceHash!==incoming.sourceHash||canon(local.source)!==canon(incoming.source))reject('Original conflict');
 const n=Math.min(local.revisions.length,incoming.revisions.length);
 for(let i=0;i<n;i++)if(canon(local.revisions[i])!==canon(incoming.revisions[i]))reject('Divergent revisions; manual review');
 return clone(local.revisions.length>=incoming.revisions.length?local:incoming);
}
