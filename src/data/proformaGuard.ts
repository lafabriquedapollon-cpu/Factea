import type{CommercialDocument}from '../domain/types.ts';
import{assertProformaGraph}from '../domain/proformaGraph.ts';
export function readProformaGraph(tx:IDBTransaction,then:(docs:CommercialDocument[])=>void,fail:(e:unknown)=>void){
 const r=tx.objectStore('documents').getAll();r.onsuccess=()=>{try{then(r.result)}catch(e){fail(e)}};
}
export function guardProformaGraph(tx:IDBTransaction,before:readonly CommercialDocument[],done:()=>void,fail:(e:unknown)=>void){
 readProformaGraph(tx,after=>{assertProformaGraph(after,before);done()},fail)
}
