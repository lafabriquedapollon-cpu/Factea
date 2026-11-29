export function decimalEdit(raw:string,max=Number.MAX_VALUE):{text:string;value:number}|null{
 const text=raw.replace(',','.').replace(/^0+(?=\d)/,'');
 if(!/^\d*(?:\.\d*)?$/.test(text))return null;
 const value=Number(text===''||text==='.'?0:text);
 return Number.isFinite(value)&&value>=0&&value<=max?{text,value}:null;
}
