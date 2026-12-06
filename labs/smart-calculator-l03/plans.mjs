const make=()=>({inputs:[],nodes:[],outputs:[]});
function input(p,id,value,unit='1',source,certainty='CONFIRMED'){p.inputs.push({id,value,unit,certainty,...(source?{source}:{})});return id}
function op(p,id,kind,args,stage='custom',slot){p.nodes.push({id,op:kind,args,stage,...(slot===undefined?{}:{slot})});return id}
export function plan(f){
 const p=make(),x=f.x;input(p,'one','1');
 if(f.family==='import'){
  for(const [id,u,source] of [['qty','kg'],['loss','1'],['buy','USD','purchaseSource'],['fx','MAD/USD'],['freight','MAD','freightSource'],['transform','MAD','transformSource'],['vat','1'],['rec','1'],['margin','1']])input(p,id,x[id],u,source);
  op(p,'buyMad','MUL',['buy','fx'],'purchase');
  op(p,'base','SUM_COST',['buyMad','freight','transform'],'purchase');
  op(p,'tax','MUL',['base','vat'],'purchase');
  op(p,'nonrecRate','SUB',['one','rec'],'purchase');
  op(p,'nonrec','MUL',['tax','nonrecRate'],'purchase');
  op(p,'cost','ADD',['base','nonrec'],'purchase');
  op(p,'recoverable','MUL',['tax','rec'],'purchase');
  op(p,'yield','SUB',['one','loss'],'transform');
  op(p,'sellable','MUL',['qty','yield'],'transform');
  op(p,'unitCost','DIV',['cost','sellable'],'pricing');
  op(p,'marginDen','SUB',['one','margin'],'pricing');
  op(p,'target','DIV',['cost','marginDen'],'pricing');
  op(p,'cash','ADD',['base','tax'],'cash');
  p.outputs=['cost','cash','sellable','unitCost','target','recoverable'];
 }else if(f.family==='tender'){
  for(const [id,u,source] of [['qty','item'],['unit','MAD/item','unitSource'],['labor','MAD','laborSource'],['overhead','MAD','overheadSource'],['risk','1'],['margin','1'],['guarantee','MAD','guaranteeSource']])input(p,id,x[id],u,source);
  op(p,'materials','MUL',['qty','unit'],'tender');
  op(p,'base','SUM_COST',['materials','labor','overhead'],'tender');
  op(p,'riskCost','MUL',['base','risk'],'tender');
  op(p,'cost','ADD',['base','riskCost'],'tender');
  op(p,'marginDen','SUB',['one','margin'],'pricing');
  op(p,'target','DIV',['cost','marginDen'],'pricing');
  op(p,'unitCost','DIV',['cost','qty'],'pricing');
  op(p,'cash','ADD',['cost','guarantee'],'cash');
  p.outputs=['cost','target','cash','unitCost'];
 }else{
  input(p,'total',x.total,'MAD','sharedSource');for(let i=0;i<3;i++)input(p,'w'+i,x['w'+i],'kg');
  for(let i=0;i<3;i++)op(p,'s'+i,'ALLOC',['total','w0','w1','w2'],'purchase',i);
  op(p,'sum01','ADD',['s0','s1'],'purchase');op(p,'sum','ADD',['sum01','s2'],'purchase');
  p.outputs=['s0','s1','s2','sum'];
 }
 return p;
}
