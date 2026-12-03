// Bounded lab only: recover ruled columns, retain row geometry, never auto-admit.
const mid=a=>{const s=[...a].sort((x,y)=>x-y);return s[Math.floor(s.length/2)];};
const cx=c=>(c.x0+c.x1)/2,cy=c=>(c.y0+c.y1)/2;
export function planColumns({width:w,height:h,gray,cells}){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w*h!==gray.length||w*h>1200000)throw Error('image bounds');
 const unique=t=>{const a=cells.filter(c=>c.text===t);if(a.length!==1)throw Error('ambiguous header '+t);return a[0]};
 const heads=['Article','Désignation','Unité com.'].map(unique), xs=heads.map(cx);if(!(xs[0]<xs[1]&&xs[1]<xs[2]))throw Error('header order');
 const units=cells.filter(c=>c.text==='PIE'&&cy(c)>cy(heads[2])).sort((a,b)=>cy(a)-cy(b));
 const sub=cells.filter(c=>/^Sou.-total$/i.test(c.text)&&cy(c)>cy(heads[1]));if(!units.length||units.length>30||sub.length!==1||cy(sub[0])<=cy(units.at(-1)))throw Error('row anchors');
 const refY=cy(units[0]), start=Math.ceil(cy(sub[0])+12), end=Math.min(h-2,start+240);if(end-start<120)throw Error('border evidence bounds');
 const pix=(x,y)=>gray[y*w+x];
 const candidates=[];
 for(let x=1;x<w-1;x++)for(let k=-12;k<=12;k++){
  const slope=k/100;let hit=0,n=0;
  for(let y=start;y<end;y+=3){const X=Math.round(x+slope*(y-refY));if(X<5||X>=w-5)continue;n++;const v=Math.min(pix(X-1,y),pix(X,y),pix(X+1,y));if((pix(X-5,y)+pix(X+5,y))/2-v>18)hit++;}
  if(n<40||hit/n<.63)continue;
  // Require support near the actual article rows, not just extrapolation from blank body.
  let nearHit=0,nearN=0;
  for(let y=Math.max(0,Math.floor(refY-25));y<Math.min(h,Math.ceil(refY+60));y+=3){const X=Math.round(x+slope*(y-refY));if(X<5||X>=w-5)continue;nearN++;const v=Math.min(pix(X-1,y),pix(X,y),pix(X+1,y));if((pix(X-5,y)+pix(X+5,y))/2-v>18)nearHit++;}
  if(nearN>=20&&nearHit/nearN>=.63)candidates.push({x,slope,score:Math.min(hit/n,nearHit/nearN),nearScore:nearHit/nearN,farScore:hit/n});
 }
 function border(lo,hi,optional=false){const a=candidates.filter(c=>c.x>lo&&c.x<hi).sort((a,b)=>b.score-a.score||Math.abs(a.slope)-Math.abs(b.slope));if(!a.length){if(optional&&lo===-1)return {x:0,slope:0,score:0,clipped:true};throw Error('missing border');}const first=a[0],peers=a.filter(c=>c.score===first.score&&c.slope===first.slope&&Math.abs(c.x-first.x)<=8);const best=peers.sort((a,b)=>a.x-b.x)[Math.floor(peers.length/2)],alt=a.find(c=>Math.abs(c.x-best.x)>8||Math.abs((c.x+c.slope*(end-refY))-(best.x+best.slope*(end-refY)))>8);if(alt&&alt.score>=best.score-.08)throw Error('ambiguous border');return best;}
 const left=border(-1,xs[0],true),middle=border(xs[0],xs[1]),right=border(xs[1],xs[2]);
 const slopes=[];for(let i=0;i<3;i++)for(let j=i+1;j<3;j++)slopes.push((cy(heads[j])-cy(heads[i]))/(xs[j]-xs[i]));const skew=mid(slopes);if(Math.abs(skew)>.12)throw Error('unsupported skew');
 const corrected=c=>cy(c)-skew*(cx(c)-xs[2]);const anchors=units.map(c=>({y:corrected(c),height:c.y1-c.y0}));
 const top=anchors[0].y-.72*anchors[0].height,bottom=corrected(sub[0])-.5*(sub[0].y1-sub[0].y0);if(bottom<=top)throw Error('invalid body');
 const point=(line,y)=>{const yy=(y+skew*(line.x-xs[2]-line.slope*refY))/(1-skew*line.slope);return [line.x+line.slope*(yy-refY),yy];};
 const region=(l,r)=>{const L={...l,x:l.x+3},R={...r,x:r.x-3},p=[point(L,top),point(R,top),point(R,bottom),point(L,bottom)];const x0=Math.max(0,Math.floor(Math.min(...p.map(a=>a[0])))),x1=Math.min(w,Math.ceil(Math.max(...p.map(a=>a[0])))),y0=Math.max(0,Math.floor(Math.min(...p.map(a=>a[1])))),y1=Math.min(h,Math.ceil(Math.max(...p.map(a=>a[1]))));if(x1-x0<10||y1-y0<6)throw Error('invalid crop');return {x0,x1,y0,y1};};
 return {reference:region(left,middle),description:region(middle,right),anchors,skew,originX:xs[2],borders:[left,middle,right]};
}
// Each crop has a measured source centre. Multiple rows cannot use the same crop.
export function bindSpatial(plan,references,descriptions){
 const fail=reason=>({status:'REVIEW_REQUIRED',reason});
 const anchors=plan.anchors;if(!anchors?.length||references.length!==anchors.length||descriptions.length<anchors.length)return fail('missing evidence');
 const projected=c=>c.y-plan.skew*(c.x-plan.originX);
 function bind(crops,kind){const out=anchors.map(()=>[]);for(const c of crops){if(!Number.isFinite(c.x)||!Number.isFinite(c.y)||typeof c.text!=='string'||!c.text.trim()||!Number.isFinite(c.mean)||c.mean<.9)throw Error('invalid or low confidence crop');const y=projected(c),ds=anchors.map((a,i)=>({i,d:Math.abs(y-a.y)})).sort((a,b)=>a.d-b.d);const a=anchors[ds[0].i];if(ds[0].d>Math.max(4,.7*a.height)||ds[1]&&ds[1].d-ds[0].d<3){if(kind==='desc'&&anchors.length===1&&y>a.y&&y-a.y<2*a.height)out[0].push(c);else throw Error('ambiguous row association');}else out[ds[0].i].push(c);}return out;}
 try{const r=bind(references,'ref'),d=bind(descriptions,'desc');if(r.some(a=>a.length!==1||!/^\d{12}$/.test(a[0].text))||d.some(a=>!a.length||a.length>3||a.some(c=>!/[\p{L}]/u.test(c.text)))||(anchors.length>1&&d.some(a=>a.length!==1)))return fail('ambiguous reference or continuation');return {status:'REVIEW_CANDIDATE',rows:r.map((a,i)=>({reference:a[0].text,descriptionLines:d[i].sort((a,b)=>projected(a)-projected(b)).map(c=>c.text),evidence:{reference:a[0],descriptions:d[i]}}))};}catch(e){return fail(String(e));}
}
export function lineCrops(gray,w,h,region,scaleX,scaleY){
 const x0=Math.max(0,Math.floor(region.x0*scaleX)),x1=Math.min(w,Math.ceil(region.x1*scaleX)),y0=Math.max(0,Math.floor(region.y0*scaleY)),y1=Math.min(h,Math.ceil(region.y1*scaleY));
 const W=x1-x0,H=y1-y0;if(W<5||H<5||W*H>2000000||H>10000)throw Error('crop bounds');
 const weights=Array.from({length:21},(_,i)=>Math.exp(-((i-10)**2)/(2*3.5**2)));const total=weights.reduce((a,b)=>a+b,0);const tmp=new Float32Array(W*H);for(let y=0;y<H;y++)for(let x=0;x<W;x++){let v=0;for(let k=-10;k<=10;k++)v+=weights[k+10]*gray[(y+y0)*w+x0+Math.max(0,Math.min(W-1,x+k))];tmp[y*W+x]=v/total;}
 const mask=new Uint8Array(W*H),counts=new Uint32Array(H);for(let y=0;y<H;y++)for(let x=0;x<W;x++){let avg=0;for(let k=-10;k<=10;k++)avg+=weights[k+10]*tmp[Math.max(0,Math.min(H-1,y+k))*W+x];if(avg/total-gray[(y+y0)*w+x+x0]>12){mask[y*W+x]=1;counts[y]++;}}
 for(let x=0;x<W;x++){let n=0;for(let y=0;y<H;y++)n+=mask[y*W+x];if(n>H*.7)for(let y=0;y<H;y++){counts[y]-=mask[y*W+x];mask[y*W+x]=0;}}
 // Remove thin persistent horizontal rules from the projection mask only. RGB OCR crops remain original.
 const rules=[];let run=-1;
 for(let y=0;y<=H;y++){const active=y<H&&counts[y]>=W*.7;if(active&&run<0)run=y;if(!active&&run>=0){if(y-run>Math.max(4,Math.ceil(scaleY*4)))throw Error('ambiguous thick horizontal mark');rules.push([run,y]);run=-1;}}
 for(const [a,b] of rules)for(let y=a;y<b;y++){mask.fill(0,y*W,(y+1)*W);counts[y]=0;}
 const threshold=Math.max(3,Math.floor(W*.008),Math.floor(Math.max(...counts)*.13));
 let start=-1;const spans=[];for(let y=0;y<=H;y++){const active=y<H&&counts[y]>=threshold;if(active&&start<0)start=y;if(!active&&start>=0){if(y-start>=3){const last=spans.at(-1);if(last&&start-last[1]<=3)last[1]=y;else spans.push([start,y]);}start=-1;}}
 return spans.filter(([a,b])=>b-a>=6).map(([a,b])=>{a=Math.max(0,a-3);b=Math.min(H,b+3);let left=W,right=0;for(let x=0;x<W;x++){let n=0;for(let y=a;y<b;y++)n+=mask[y*W+x];if(n>=2){left=Math.min(left,x);right=Math.max(right,x+1);}}if(right<=left)throw Error('empty line');return {x0:x0+Math.max(0,left-4),x1:x0+Math.min(W,right+4),y0:y0+a,y1:y0+b};});
}
