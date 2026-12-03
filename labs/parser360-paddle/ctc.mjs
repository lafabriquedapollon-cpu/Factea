export function decodeCTC(data,dims,alphabet){
 if(dims.length!==3||dims[0]!==1||dims[2]!==alphabet.length||dims[1]*dims[2]!==data.length||alphabet[0]!==''||alphabet.at(-1)!==' ')throw Error('invalid CTC contract');
 const chars=[],scores=[];let previous=-1,maxSumError=0;
 for(let t=0;t<dims[1];t++){
  let best=-1,score=-Infinity,sum=0;
  for(let k=0;k<dims[2];k++){const v=data[t*dims[2]+k];if(!Number.isFinite(v)||v<0||v>1.00001)throw Error('not finite probabilities');sum+=v;if(v>score){score=v;best=k;}}
  maxSumError=Math.max(maxSumError,Math.abs(sum-1));
  if(Math.abs(sum-1)>0.005)throw Error('unexpected probability normalization');
  if(best!==0&&best!==previous){chars.push(alphabet[best]);scores.push(score);}
  previous=best;
 }
 return {text:chars.join(''),scores,mean:scores.length?scores.reduce((s,x)=>s+x,0)/scores.length:0,maxSumError};
}
