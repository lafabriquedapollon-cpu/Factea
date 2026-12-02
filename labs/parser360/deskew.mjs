// Independent geometric experiment; source word text never modified.
const median=a=>{const b=[...a].sort((x,y)=>x-y);return b.length%2?b[b.length>>1]:(b[b.length/2-1]+b[b.length/2])/2};
export function estimateSkew(words){
 const groups=new Map();
 for(const w of words){if(!w.line||![w.x,w.y,w.w,w.h].every(Number.isFinite)||w.h<=0||w.w<=0)continue;const a=groups.get(w.line)||[];a.push(w);groups.set(w.line,a)}
 const height=median(words.map(w=>w.h).filter(h=>Number.isFinite(h)&&h>0));if(!Number.isFinite(height))return{applied:false,slope:0,support:0};
 const slopes=[];
 for(const group of groups.values()){
  const a=[...group].sort((x,y)=>x.x-y.x);if(a.length<2)continue;
  const first=a[0],last=a.at(-1),dx=last.x+last.w/2-first.x-first.w/2;
  if(dx<height*8)continue;
  const slope=(last.y+last.h/2-first.y-first.h/2)/dx;
  if(Number.isFinite(slope)&&Math.abs(slope)<=.15)slopes.push(slope);
 }
 if(slopes.length<3)return{applied:false,slope:0,support:slopes.length};
 const slope=median(slopes),mad=median(slopes.map(x=>Math.abs(x-slope)));
 if(Math.abs(slope)<.009||mad>.015)return{applied:false,slope:0,support:slopes.length,mad};
 return{applied:true,slope,support:slopes.length,mad};
}
export function correctedWords(words){
 const estimate=estimateSkew(words);
 return{estimate,words:words.map(w=>({...w,y:w.y-estimate.slope*(w.x+w.w/2)}))};
}
