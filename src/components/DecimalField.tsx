import{useRef,useState}from'react';
import{decimalEdit}from'../domain/decimalEdit.ts';
export function DecimalField({value,onValue,onCommit,max,label}:{value:number;onValue:(value:number)=>void;onCommit?:(value:number,initial:number)=>void;max?:number;label:string}){
 const [raw,setRaw]=useState<string|null>(null),initial=useRef(value),last=useRef(value);
 return <input type="text" inputMode="decimal" aria-label={label} value={raw??String(value)} onFocus={()=>{initial.current=value;last.current=value;setRaw(String(value))}} onChange={e=>{const n=decimalEdit(e.target.value,max);if(!n)return;setRaw(n.text);last.current=n.value;onValue(n.value)}} onBlur={()=>{setRaw(null);if(last.current!==initial.current)onCommit?.(last.current,initial.current)}}/>;
}
