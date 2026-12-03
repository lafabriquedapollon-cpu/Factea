// Bounded axis-aligned DB-map approximation, not Paddle polygon/unclip parity.
export function boxesFromMap(data,w,h){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h!==data.length||w*h>1200000)throw Error('invalid map');
 const seen=new Uint8Array(data.length),q=new Int32Array(data.length),boxes=[];
 for(let i=0;i<data.length;i++){
  if(!Number.isFinite(data[i])||data[i]<0||data[i]>1.00001)throw Error('invalid probability map');
  if(seen[i]||data[i]<=0.2)continue;
  let read=0,end=1;q[0]=i;seen[i]=1;let x0=w,y0=h,x1=0,y1=0,sum=0;
  while(read<end){
   const k=q[read++],x=k%w,y=Math.floor(k/w);
   x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);sum+=data[k];
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
    const nx=x+dx,ny=y+dy;if(nx<0||nx>=w||ny<0||ny>=h)continue;
    const j=ny*w+nx;if(!seen[j]&&data[j]>0.2){seen[j]=1;q[end++]=j;}
   }
  }
  if(end<8||x1-x0<2||y1-y0<2||sum/end<0.45)continue;
  const bw=x1-x0+1,bh=y1-y0+1,pad=Math.ceil(1.4*bw*bh/(2*(bw+bh)))+2;
  boxes.push({x0:Math.max(0,x0-pad),y0:Math.max(0,y0-pad),x1:Math.min(w,x1+1+pad),y1:Math.min(h,y1+1+pad),score:sum/end});
  if(boxes.length>200)throw Error('too many text boxes');
 }
 return boxes;
}
const cy=b=>(b.y0+b.y1)/2;
export function groupRows(boxes){
 const rows=[];
 for(const b of [...boxes].sort((a,b)=>cy(a)-cy(b)||a.x0-b.x0)){
  const row=rows.find(r=>Math.abs(cy(r[0])-cy(b))<=Math.min(r[0].y1-r[0].y0,b.y1-b.y0)*0.45);
  if(row)row.push(b);else rows.push([b]);
 }
 return rows.sort((a,b)=>cy(a[0])-cy(b[0])).map(r=>r.sort((a,b)=>a.x0-b.x0));
}
export function mergeNearby(boxes){
 const result=[];
 for(const row of groupRows(boxes)){
  let current=null;
  for(const b of row){
   if(current&&b.x0-current.x1<=0.25*Math.min(current.y1-current.y0,b.y1-b.y0)){
    current={x0:Math.min(current.x0,b.x0),x1:Math.max(current.x1,b.x1),y0:Math.min(current.y0,b.y0),y1:Math.max(current.y1,b.y1),score:Math.min(current.score,b.score)};
   }else{if(current)result.push(current);current={...b};}
  }
  if(current)result.push(current);
 }
 return result;
}
const cents=s=>{if(!/^\d{1,8}\.\d{2}$/.test(s))throw Error('amount format');return BigInt(s.replace('.',''));};
export function assess(rows){
 try{
  // Deliberately bounded clean-table grammar; no source rewriting or persistence.
  const head=rows.findIndex(r=>r.join('|')==='ARTICLE|QTE|PU|HT');
  if(head!==0)throw Error('header');
  const items=[];let i=1,ht=0n;
  while(i<rows.length&&rows[i].length===4){
   const [label,q,p,a]=rows[i++];
   if(!/^[A-Z]+$/.test(label)||!/^\d{1,6}$/.test(q)||BigInt(q)<=0n)throw Error('item');
   const price=cents(p),amount=cents(a);if(BigInt(q)*price!==amount)throw Error('line amount');
   ht+=amount;items.push([label,q,p,a]);
  }
  if(items.length<1||rows.length-i!==3||rows[i]?.[0]!=='HT'||rows[i+1]?.[0]!=='TVA'||rows[i+2]?.[0]!=='TTC'||rows.slice(i).some(r=>r.length!==2))throw Error('summary');
  const subtotal=cents(rows[i][1]),vat=cents(rows[i+1][1]),total=cents(rows[i+2][1]);
  if(ht!==subtotal||vat!==((subtotal*20n+50n)/100n)||subtotal+vat!==total)throw Error('reconciliation');
  return {status:'REVIEW_CANDIDATE',items,totals:[rows[i][1],rows[i+1][1],rows[i+2][1]]};
 }catch(e){return {status:'REVIEW_REQUIRED',reason:String(e)};}
}
